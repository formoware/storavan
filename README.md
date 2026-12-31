# storavan-widget

A page showing the water level in Storavan: the current level, the recent change,
and a graph comparing this year with earlier years.

| File | What it does |
|---|---|
| `storavan.csv` | All readings: one date and level per row |
| `collect.py` | Fetches new readings from the power company's page |
| `.github/workflows/update.yml` | Runs the collector daily and publishes the page |
| `index.html` | The content of the page |
| `style.css` | Colors, type and layout |
| `calc.js` | Calculations: trends, yearly lines, shaded band |
| `app.js` | Shows the figures and draws the graph |

To see the page on your own computer, run this in the project folder and open
http://localhost:8000

    python3 -m http.server
