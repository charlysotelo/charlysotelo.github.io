# charlysotelo.github.io

Source for <https://charlysotelo.github.io/>, served by GitHub Pages straight from this branch. There is no build step.

| File | What it does |
| --- | --- |
| `index.html` | All page content: hero, about, projects, explorations, contact |
| `styles.css` | Layout, light and dark themes, motion |
| `main.js` | Theme toggle, scroll reveals, and the interactive point-cloud hero (three.js, loaded from jsDelivr) |

The hero is a 120 × 120 grid of points whose heights are computed in a vertex shader. Moving the cursor presses a dent into the field, and the wave button cycles through four height functions. It pauses when off screen and stays still for visitors who prefer reduced motion.

To preview locally, serve the folder with any static server, for example `python3 -m http.server`, and open <http://localhost:8000>.

An Experience section is drafted in `index.html` inside an HTML comment; fill it in and remove the comment markers to show it.
