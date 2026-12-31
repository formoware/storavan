"""Reads Storavan's water levels from the power company's page and adds them to storavan.csv.

Run by hand with:  python3 collect.py
GitHub runs it every day (see .github/workflows/update.yml).
If anything looks wrong it stops with an error and leaves storavan.csv untouched.
"""
import csv
import datetime as dt
import os
import re
import sys
import urllib.request
from html.parser import HTMLParser

URL = "https://www.skelleftealven.se/vattenstaand/"
LAKE = "Storavan"
FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "storavan.csv")

# Levels outside this range are treated as errors. It is wider than the legal
# range (418-420 m) so that a real, unusual level is still saved.
LOWEST, HIGHEST = 416, 422

# Stop with an error (GitHub then emails you) if the newest reading is older than this.
MAX_AGE_DAYS = 7

MONTHS = {"jan": 1, "feb": 2, "mar": 3, "apr": 4, "maj": 5, "jun": 6,
          "jul": 7, "aug": 8, "sep": 9, "okt": 10, "nov": 11, "dec": 12}


class LakeTable(HTMLParser):
    """Finds the table that follows the lake's heading and keeps its cells."""

    def __init__(self):
        super().__init__()
        self.heading = ""
        self.cell = None          # the kind of cell being read: h5, th or td
        self.text = ""
        self.dates, self.levels = [], []

    def handle_starttag(self, tag, attrs):
        if tag in ("h5", "th", "td"):
            self.cell, self.text = tag, ""

    def handle_data(self, data):
        if self.cell:
            self.text += data

    def handle_endtag(self, tag):
        if tag != self.cell:
            return
        text = " ".join(self.text.split())
        if tag == "h5":
            self.heading = text
        elif self.heading == LAKE:
            (self.dates if tag == "th" else self.levels).append(text)
        self.cell = None


def to_date(text, today):
    """'31 dec.' -> a full date. The page leaves out the year, so use the most
    recent one that does not put the date in the future."""
    match = re.match(r"(\d{1,2}) ([a-zåäö]{3})", text.lower())
    if not match or match[2] not in MONTHS:
        raise ValueError(f"Cannot understand the date '{text}'")
    for year in (today.year, today.year - 1):
        try:
            date = dt.date(year, MONTHS[match[2]], int(match[1]))
        except ValueError:        # 29 February in a normal year
            continue
        if date <= today:
            return date
    raise ValueError(f"Cannot find a year for the date '{text}'")


def parse(html, today):
    table = LakeTable()
    table.feed(html)
    if not table.dates or len(table.dates) != len(table.levels):
        raise ValueError(f"The {LAKE} table is missing or has changed "
                         f"({len(table.dates)} dates, {len(table.levels)} levels)")
    readings = {}
    for date_text, level_text in zip(table.dates, table.levels):
        if level_text in ("", "-", "–"):
            continue              # no reading that day
        date = to_date(date_text, today)
        level = float(level_text.replace(",", "."))
        if not LOWEST <= level <= HIGHEST:
            raise ValueError(f"Unlikely level {level} on {date}")
        if (today - date).days > 31:
            raise ValueError(f"Unexpectedly old date {date}")
        readings[date.isoformat()] = f"{level:.2f}"
    if not readings:
        raise ValueError("The table has no readings")
    return readings


def main():
    # Swedish winter time, as GitHub's computers use UTC.
    today = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=1)).date()
    request = urllib.request.Request(URL, headers={"User-Agent": "Mozilla/5.0 (compatible; water-level-reader)"})
    with urllib.request.urlopen(request, timeout=60) as response:
        new = parse(response.read().decode("utf-8"), today)

    with open(FILE, encoding="utf-8-sig", newline="") as f:
        saved = {row["date"]: row["level_m"] for row in csv.DictReader(f)}

    changes = 0
    for date, level in sorted(new.items()):
        if date not in saved:
            print(f"Added {date}: {level}")
        elif float(saved[date]) != float(level):
            print(f"Corrected {date}: {saved[date]} -> {level}")
        else:
            continue
        saved[date] = level
        changes += 1

    if changes:
        with open(FILE + ".tmp", "w", encoding="utf-8", newline="") as f:
            writer = csv.writer(f)
            writer.writerow(["date", "level_m"])
            writer.writerows(sorted(saved.items()))
        os.replace(FILE + ".tmp", FILE)
    else:
        print("Nothing new")

    newest = dt.date.fromisoformat(max(new))
    if (today - newest).days > MAX_AGE_DAYS:
        sys.exit(f"The page has not been updated since {newest}")


if __name__ == "__main__":
    main()
