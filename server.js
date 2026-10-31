const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json());

// Server statiske filer (HTML, CSS, JS) direkte fra projektets root-mappe
app.use(express.static(path.join(__dirname)));

// Backend route til at hente og parse RSS-feeds server-side
app.get('/api/parse-feed', async (req, res) => {
  const feedUrl = req.query.url;
  if (!feedUrl) {
    return res.status(400).json({ error: 'Missing feed URL' });
  }

  try {
    const response = await fetch(feedUrl);
    const xmlText = await response.text();
    res.json({ success: true, xml: xmlText });
  } catch (err) {
    console.error("Server fetch error:", err);
    res.status(500).json({ error: 'Failed to fetch feed from server' });
  }
});

app.listen(PORT, () => {
  console.log(`PodFlow kører på http://localhost:${PORT}`);
});