"""Check the rendered candidate against the public CMS projection, offline."""
from hashlib import sha256
from html.parser import HTMLParser
import json
from pathlib import Path
import sys

DEFAULT_TITLE = "תוכנית שמתאימה את עצמה אלייך ובונה לך הרגלים שנשארים."
WITHDRAWN_TITLE = "הדף עוד לא פורסם"


def signature(version, title):
    if not isinstance(title, str) or not title.strip():
        raise ValueError("Empty landing title")
    return f"{version}-{sha256(' '.join(title.split()).encode()).hexdigest()}"


def expected(projection):
    if projection.get("published") is False:
        return signature("withdrawn", WITHDRAWN_TITLE)
    version = projection.get("version")
    if projection.get("published") is not True or type(version) is not int or version < 1:
        raise ValueError("Invalid public landing projection")
    legacy = Path(__file__).resolve().parents[2] / "src/content/landing-cms-2026-12-12.json"
    title = projection["title"]
    if title == json.loads(legacy.read_text(encoding="utf-8"))["hero"]["title"]:
        title = DEFAULT_TITLE
    return signature(version, title)


class LandingParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.mains = []
        self.headings = []
        self.title = []
        self.in_main = self.in_heading = False
        self.hero = False

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        if tag == "main":
            self.mains.append(attrs)
            self.in_main = True
        if attrs.get("id") == "sec-hero":
            self.hero = self.in_main
        if tag == "h1":
            if not self.in_main:
                raise ValueError("Heading outside main")
            self.headings.append(attrs)
            self.in_heading = True
        if self.in_heading and tag not in ("h1", "span"):
            raise ValueError("Unexpected heading markup")

    def handle_endtag(self, tag):
        if tag == "main":
            self.in_main = False
        if tag == "h1":
            self.in_heading = False

    def handle_data(self, text):
        if self.in_heading:
            self.title.append(text)

    def check(self, reference):
        if self.in_main or self.in_heading or len(self.mains) != 1 or len(self.headings) != 1:
            return False
        main, heading = self.mains[0], self.headings[0]
        version = main.get("data-landing-version")
        if main.get("id") != "main" or not version:
            return False
        if version == "withdrawn":
            if self.hero or "lp-unpub" not in main.get("class", "").split() or heading.get("id"):
                return False
        elif not self.hero or heading.get("id") != "txt-hero-title":
            return False
        return signature(version, "".join(self.title)) == reference


if __name__ == "__main__":
    try:
        if sys.argv[1:] == ["--expected"]:
            print(expected(json.load(sys.stdin)))
        elif len(sys.argv) == 3 and sys.argv[1] == "--check":
            parser = LandingParser()
            parser.feed(sys.stdin.read())
            parser.close()
            if not parser.check(sys.argv[2]):
                raise ValueError("Candidate mismatch")
        else:
            raise ValueError("Missing arguments")
    except (ValueError, KeyError, TypeError, AttributeError):
        sys.exit("Could not verify candidate landing page against public CMS snapshot")
