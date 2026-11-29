#!/usr/bin/env python3
"""Portfolio section suite (stdlib only). Run: python3 tests/check.py [--online]

Covers structure, per-section content contracts, copy rules, asset wiring,
JS/CSS hook presence, and deploy files. --online GETs every outbound https
link and expects HTTP < 400.
"""
import os
import re
import sys
import urllib.request
import xml.dom.minidom
from html.parser import HTMLParser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link",
        "meta", "param", "source", "track", "wbr", "circle", "path", "rect"}
PASS, FAIL = [], []


def check(name, cond, detail=""):
    (PASS if cond else FAIL).append(name)
    if not cond:
        print(f"FAIL {name} {detail}")


class Doc(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack, self.errors = [], []
        self.ids, self.headings = {}, []
        self.links, self.imgs, self.texts = [], [], []
        self.in_skip = 0
        self.sections = {}

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in ("script", "style"):
            self.in_skip += 1
        if tag not in VOID:
            self.stack.append((tag, self.getpos()))
        if "id" in a:
            self.ids.setdefault(a["id"], []).append(self.getpos())
        if tag in ("h1", "h2", "h3", "h4", "h5", "h6"):
            self.headings.append((tag, self.getpos()))
        if tag == "a" and "href" in a:
            self.links.append((a["href"], self.getpos()))
        if tag == "img":
            self.imgs.append((a.get("src", ""), a.get("alt", None), self.getpos()))
        if tag == "section" and "id" in a:
            self.sections[a["id"]] = self.getpos()

    def handle_endtag(self, tag):
        if tag in ("script", "style"):
            self.in_skip -= 1
        if tag in VOID:
            return
        if self.stack and self.stack[-1][0] == tag:
            self.stack.pop()
        else:
            names = [t for t, _ in self.stack]
            if tag in names:
                while self.stack and self.stack[-1][0] != tag:
                    self.errors.append(f"unclosed <{self.stack[-1][0]}> at {self.stack[-1][1]}")
                    self.stack.pop()
                self.stack.pop()
            else:
                self.errors.append(f"stray </{tag}> at {self.getpos()}")

    def handle_data(self, data):
        if self.in_skip:
            return
        t = data.strip()
        if t:
            self.texts.append((t, self.getpos()))


def section_html(src, section_id):
    m = re.search(rf'<section[^>]*id="{section_id}"[^>]*>(.*?)</section>',
                  src, re.S)
    return m.group(1) if m else ""


def main():
    online = "--online" in sys.argv
    src = open(f"{ROOT}/index.html", encoding="utf-8").read()
    css = open(f"{ROOT}/portfolio.css", encoding="utf-8").read()
    theme = open(f"{ROOT}/theme/style.css", encoding="utf-8").read()
    fx = open(f"{ROOT}/assets/js/section-fx.js", encoding="utf-8").read()
    p = Doc()
    p.feed(src)
    for tag, pos in p.stack:
        p.errors.append(f"unclosed <{tag}> opened at {pos}")

    # ---- global structure ----
    check("tags-balanced", not p.errors, "; ".join(p.errors[:3]))
    check("ids-unique", all(len(v) == 1 for v in p.ids.values()))
    check("single-h1", sum(1 for t, _ in p.headings if t == "h1") == 1)
    levels = [int(t[1]) for t, _ in p.headings]
    check("heading-order", all(b <= a + 1 for a, b in zip(levels, levels[1:])))
    check("css-braces", css.count("{") == css.count("}"))
    for ident in ("hero", "solutions", "deployments", "protocols", "contact"):
        check(f"section-#{ident}", ident in p.sections)
    check("section-count-5", len(p.sections) == 5, str(sorted(p.sections)))

    # ---- anchors + local assets ----
    for href, pos in p.links:
        if href.startswith(("http", "mailto:", "tel:", "data:")) or href == "#":
            continue
        if href.startswith("#"):
            check(f"anchor-{href}", href[1:] in p.ids, f"at {pos}")
        else:
            path = href.split("?")[0].split("#")[0]
            check(f"asset-{path}", os.path.exists(f"{ROOT}/{path}"), f"at {pos}")
    for s, alt, pos in p.imgs:
        if s.startswith(("http", "data:")):
            continue
        check(f"img-exists-{s}", os.path.exists(f"{ROOT}/{s}"), f"at {pos}")
        check("img-has-alt", alt is not None, f"at {pos}")
    for local in ("theme/style.css", "portfolio.css", "assets/js/section-fx.js",
                  "theme/assets/favicon.svg", "theme/assets/favicon.png",
                  "theme/assets/logo.svg",
                  "assets/Resume/Stanley_Chege_Thuita_Bitcoin_CV.pdf"):
        check(f"tracked-{local}", os.path.exists(f"{ROOT}/{local}"))

    # ---- copy rules (brand guide: no em/en dashes, semicolons, hyphens) ----
    copy_srcs = list(p.texts)
    for m in re.finditer(r"<title>(.*?)</title>|<meta[^>]+content=\"([^\"]+)\"|alt=\"([^\"]+)\"", src):
        txt = next(g for g in m.groups() if g)
        if txt.startswith(("http", "width=", "index,")):
            continue
        copy_srcs.append((txt, "head"))
    allowed = {"M-Pesa", "Tele-Birr"}
    for t, pos in copy_srcs:
        check("copy-no-emdash", "—" not in t and "–" not in t, repr(t[:60]))
        check("copy-no-semicolon", ";" not in t, repr(t[:60]))
        for w in re.findall(r"[A-Za-z0-9]+-[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*", t):
            check(f"copy-no-hyphen-{w}", w in allowed, repr(t[:60]))

    # ---- leftover bans ----
    for pat in ["DM Sans", "DM Serif", "Plus Jakarta", "hero-animated-painpoint",
                "painPoint", "portfolio-card", "'Inter'", "hero-plasticity-canvas",
                "__hero3D", "__hero2D"]:
        check(f"ban-{pat}", pat not in src and pat not in css)

    # ---- S1 nav ----
    nav = re.search(r"<nav[^>]*aria-label=\"Main navigation\"[^>]*>(.*?)</nav>", src, re.S)
    check("nav-present", bool(nav))
    if nav:
        links = re.findall(r'href="([^"]+)"', nav.group(1))
        for want in ("#solutions", "#deployments", "#protocols"):
            check(f"nav-link-{want}", want in links)
        check("nav-cta-contact", 'href="#contact"' in nav.group(1))
    check("nav-toggle-wired", 'aria-controls="mobile-menu"' in src and 'aria-expanded=' in src)
    check("nav-escape-close", "key === 'Escape'" in src)
    check("nav-morph-js", "initializeNavMorph" in src)
    check("nav-observer-js", "aria-current" in src)
    mob = re.search(r'<div id="mobile-menu".*?</div>\s*</div>', src, re.S)
    check("mobile-menu-links", bool(mob) and mob.group(0).count("al-mobile-nav-link") >= 2)

    # ---- S2 hero ----
    hero = section_html(src, "hero")
    check("hero-h1", "<h1>" in hero)
    check("hero-description", "hero-description" in hero)
    check("hero-ctas", hero.count('class="hero-primary"') == 1
          and hero.count('class="hero-secondary"') == 1)
    check("hero-proof-3", hero.count("<li><strong>") == 3)
    check("hero-no-canvas", "<canvas" not in hero)
    check("hero-photo-preload",
          "hero-stanley-1600.jpg" in hero and 'rel="preload"' in src)
    cue = re.search(r'<button[^>]*class="hero-scroll"[^>]*data-scroll-to="([^"]+)"', hero)
    check("hero-cue", bool(cue))
    if cue:
        check("hero-cue-resolves", cue.group(1)[1:] in p.ids, cue.group(1))

    # ---- S3 ticker ----
    tickers = re.findall(r'<ul class="ticker-list"[^>]*>(.*?)</ul>', src, re.S)
    check("ticker-two-lists", len(tickers) == 2)
    if len(tickers) == 2:
        items = [re.findall(r"<li>(.*?)</li>", t) for t in tickers]
        check("ticker-items-8+", all(len(i) >= 8 for i in items))
        check("ticker-identical", items[0] == items[1])
        check("ticker-second-hidden", '<ul class="ticker-list" aria-hidden="true">' in src)
    check("ticker-pause-css", "animation-play-state: paused" in css)

    # ---- S4 capabilities ----
    caps = section_html(src, "solutions")
    rows = re.findall(r'<article class="cap-row">(.*?)</article>', caps, re.S)
    check("caps-3-rows", len(rows) == 3)
    for i, r in enumerate(rows):
        check(f"caps-{i}-h3p", "<h3>" in r and "<p>" in r)
    check("caps-single-cta", caps.count('class="btn-primary"') == 1
          and 'href="#contact"' in caps)

    # ---- S5 work ----
    work = section_html(src, "deployments")
    feat = re.search(r'<article class="work-featured"[^>]*>(.*?)</article>', work, re.S)
    check("work-featured", bool(feat))
    if feat:
        f = feat.group(0)
        check("work-featured-media", 'class="work-media"' in f and 'loading="lazy"' in f)
        check("work-featured-live", "media-live" in f)
        check("work-featured-h3p", "<h3>" in f and "<p>" in f)
        check("work-featured-extlink", 'target="_blank"' in f and "https://" in f)
        check("work-featured-datacat", "data-cat=" in f)
    cards = re.findall(r'<article class="work-card"[^>]*>(.*?)</article>', work, re.S)
    check("work-cards-3", len(cards) == 3, f"found {len(cards)}")
    for i, c in enumerate(cards):
        check(f"work-{i}-media-live", 'class="work-media"' in c and "media-live" in c)
        check(f"work-{i}-h3p", "<h3>" in c and "<p>" in c)
        check(f"work-{i}-extlink", 'target="_blank"' in c and "https://" in c)
    check("work-archive-extlink", "work-archive" in work and "https://altradits.com/portfolio" in work)
    check("work-motion-js", "initializeWorkMotion" in src)
    check("work-mediaclicks-js", "initializeMediaClicks" in src)

    # ---- S6 protocols + tracker ----
    oss = section_html(src, "protocols")
    orows = re.findall(r'<article class="oss-row">(.*?)</article>', oss, re.S)
    check("oss-3-rows", len(orows) == 3)
    for i, r in enumerate(orows):
        check(f"oss-{i}-org", "oss-name" in r and "oss-scope" in r)
        check(f"oss-{i}-h3p", "<h3>" in r and "<p>" in r)
    tiles = re.findall(r"<li>\s*<a href=\"(https://github.com/[^\"]+)\"[^>]*>\s*<img[^>]*>\s*<span>([^<]+)</span>",
                       oss)
    check("oss-tiles-7", len(tiles) == 7, f"found {len(tiles)}")
    check("oss-tracker-link", "https://altradits.com/tracker" in oss)
    check("oss-track-note", "oss-track-note" in oss)
    for img in re.findall(r'<ul class="oss-tiles">.*?</ul>', oss, re.S):
        for s in re.findall(r'src="([^"]+)"', img):
            check(f"oss-tile-img-{s}", os.path.exists(f"{ROOT}/{s}"))

    # ---- S7 contact finale ----
    contact = section_html(src, "contact")
    check("contact-h2", "<h2" in contact)
    strip = re.search(r'<ol class="path-strip".*?</ol>', contact, re.S)
    check("contact-pathstrip-3", bool(strip) and strip.group(0).count("<li>") == 3)
    check("contact-hints-3", contact.count("<li>") >= 6)  # strip + hints
    check("contact-whatsapp", "https://wa.me/254707172370" in contact)
    check("contact-email", "mailto:altradits@gmail.com" in contact)
    check("contact-cv", "Stanley_Chege_Thuita_Bitcoin_CV.pdf" in contact)
    m = re.search(r'<div class="finale-about">.*?<img[^>]*alt="([^"]+)"', contact, re.S)
    check("contact-portrait-alt", bool(m and m.group(1).strip()))

    # ---- S8 footer + 3D ----
    check("footer-coin-canvas", '<canvas class="footer-coin" data-fx="coin"' in src)
    check("footer-fx-module", '<script type="module" src="assets/js/section-fx.js">' in src)
    check("footer-importmap", '"three": "https://cdn.jsdelivr.net/npm/three@' in src)
    check("fx-lazy-init", "IntersectionObserver" in fx and "rootMargin" in fx)
    check("fx-reduced-motion", "prefers-reduced-motion" in fx)
    check("fx-webgl-guard", "no WebGL" in fx)
    fm = re.search(r'<nav class="footer-nav"[^>]*>(.*?)</nav>', src, re.S)
    check("footer-nav-present", bool(fm))
    if fm:
        for href in re.findall(r'href="(#[^"]+)"', fm.group(1)):
            check(f"footer-resolves-{href}", href[1:] in p.ids)
    check("footer-copyright", "Copyright ©" in src and "Stanley Chege Thuita" in src)

    # ---- inline JS initializers ----
    for fn in ("initializeReveals", "initializeCue", "initializeWorkMotion",
               "initializeStageMotion", "initializeNavMorph", "initializeMediaClicks",
               "initializePage"):
        check(f"js-{fn}", fn in src)
    check("js-stage-magnetic", "magnetic" in src)

    # ---- required CSS hooks ----
    for cls in ("hero-proof", "hero-scroll", "cue-drop", "cap-row", "cap-cta",
                "work-featured", "work-grid", "work-card", "work-cta", "work-archive",
                "media-live", "live-pulse", "oss-row", "oss-track", "oss-tiles",
                "path-strip", "contact-card", "brief-hints", "finale-about",
                "contact-alt", "btn-primary", "btn-secondary", "text-link",
                "footer-nav", "footer-coin", "ticker", "ticker-scroll",
                "will-reveal"):
        check(f"css-{cls}", cls in css)

    # ---- deploy files ----
    for f in ("robots.txt", "sitemap.xml", "404.html", ".vercelignore", "vercel.json"):
        check(f"deploy-{f}", os.path.exists(f"{ROOT}/{f}"))
    try:
        xml.dom.minidom.parse(f"{ROOT}/sitemap.xml")
        check("sitemap-xml", True)
    except Exception as e:  # noqa: BLE001 - report parse failure
        check("sitemap-xml", False, str(e))
    vercel = open(f"{ROOT}/vercel.json", encoding="utf-8").read()
    check("csp-tailwind", "https://cdn.tailwindcss.com" in vercel)
    check("csp-jsdelivr", "https://cdn.jsdelivr.net" in vercel)
    ignore = open(f"{ROOT}/.vercelignore", encoding="utf-8").read()
    for entry in ("agent/", "skills-lock.json", "tests/"):
        check(f"ignore-{entry}", entry in ignore)

    # ---- online link check ----
    if online:
        seen = set()
        urls = [h for h, _ in p.links]
        urls += re.findall(r'(?:src|href)="(https://[^"]+)"', src)
        urls += re.findall(r"href='(https://[^']+)'", src)
        for href in urls:
            if not href.startswith("https://") or href in seen:
                continue
            if re.fullmatch(r"https://[^/]+/?", href):
                continue  # bare preconnect origin, not a fetchable resource
            seen.add(href)
            try:
                req = urllib.request.Request(href, headers={"User-Agent": "Mozilla/5.0"},
                                             method="HEAD")
                code = urllib.request.urlopen(req, timeout=20).status
            except Exception as e:  # noqa: BLE001 - report any fetch failure
                code = f"ERR {type(e).__name__}"
            check(f"online-{href[:70]}", code == 200, str(code))

    print(f"\n{len(PASS)} passed, {len(FAIL)} failed")
    sys.exit(1 if FAIL else 0)


main()
