"""One polite HTTP client: honest User-Agent, robots.txt, per-host delay, retries."""

from __future__ import annotations

import os
import threading
import time
from urllib import robotparser
from urllib.parse import urlparse

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

DEFAULT_UA = "LeadFinder/1.0 (+https://github.com/khazaima-aslam/scrapper)"


class PoliteClient:
    def __init__(self, user_agent: str | None = None, delay: float = 1.5, timeout: float = 15.0):
        self.user_agent = user_agent or os.getenv("LEADFINDER_USER_AGENT") or DEFAULT_UA
        self.delay = delay
        self.timeout = timeout
        self.session = requests.Session()
        retry = Retry(total=2, backoff_factor=1.0, status_forcelist=(429, 500, 502, 503, 504),
                      allowed_methods=("GET", "POST"), respect_retry_after_header=True)
        adapter = HTTPAdapter(max_retries=retry, pool_maxsize=32)
        self.session.mount("http://", adapter)
        self.session.mount("https://", adapter)
        self.session.headers.update({"User-Agent": self.user_agent,
                                     "Accept-Language": "en;q=0.9,*;q=0.5"})
        self._robots: dict[str, robotparser.RobotFileParser | None] = {}
        self._last_hit: dict[str, float] = {}
        self._lock = threading.Lock()
        self._host_locks: dict[str, threading.Lock] = {}

    # -- robots.txt -------------------------------------------------------
    def allowed(self, url: str) -> bool:
        p = urlparse(url)
        base = f"{p.scheme}://{p.netloc}"
        with self._lock:
            known = base in self._robots
        if not known:
            rp: robotparser.RobotFileParser | None = robotparser.RobotFileParser()
            try:
                r = self.session.get(base + "/robots.txt", timeout=self.timeout)
                if r.status_code in (401, 403):
                    rp.disallow_all = True
                elif r.status_code >= 400:
                    rp.allow_all = True
                else:
                    rp.parse(r.text.splitlines())
            except requests.RequestException:
                rp = None  # robots.txt unreachable: treat as allowed, like major crawlers do
            with self._lock:
                self._robots[base] = rp
        rp = self._robots[base]
        return True if rp is None else rp.can_fetch(self.user_agent, url)

    # -- throttled requests ----------------------------------------------
    def _wait_turn(self, host: str) -> threading.Lock:
        with self._lock:
            lock = self._host_locks.setdefault(host, threading.Lock())
        lock.acquire()
        last = self._last_hit.get(host, 0.0)
        gap = time.monotonic() - last
        if gap < self.delay:
            time.sleep(self.delay - gap)
        return lock

    def get(self, url: str, *, respect_robots: bool = True, **kw) -> requests.Response | None:
        if respect_robots and not self.allowed(url):
            return None
        host = urlparse(url).netloc
        lock = self._wait_turn(host)
        try:
            return self.session.get(url, timeout=kw.pop("timeout", self.timeout), **kw)
        finally:
            self._last_hit[host] = time.monotonic()
            lock.release()

    def api_get(self, url: str, **kw) -> requests.Response:
        """For official APIs (no robots.txt check, still throttled)."""
        host = urlparse(url).netloc
        lock = self._wait_turn(host)
        try:
            return self.session.get(url, timeout=kw.pop("timeout", 60), **kw)
        finally:
            self._last_hit[host] = time.monotonic()
            lock.release()

    def api_post(self, url: str, **kw) -> requests.Response:
        host = urlparse(url).netloc
        lock = self._wait_turn(host)
        try:
            return self.session.post(url, timeout=kw.pop("timeout", 120), **kw)
        finally:
            self._last_hit[host] = time.monotonic()
            lock.release()
