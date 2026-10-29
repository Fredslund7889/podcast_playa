const express = require('express');
const cors = require('cors');

const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json());

// Backend route to fetch and parse podcast feeds server-side
app.get('/api/parse-feed', async (req, res) => {
  const feedUrl = req.query.url;
  if (!feedUrl) {
    return res.status(400).json({ error: 'Missing feed URL' });
  }

  try {
    // Server-to-server fetch bypasses all browser CORS limitations!
    const response = await fetch(feedUrl);
    const xmlText = await response.text();

    // Send the raw XML back to the frontend to parse, 
    // or parse it here and return clean JSON. Returning XML string is easiest:
    res.json({ success: true, xml: xmlText });
  } catch (err) {
    console.error("Server fetch error:", err);
    res.status(500).json({ error: 'Failed to fetch feed from server' });
  }
});

app.listen(PORT, () => {
  console.log(`PodFlow backend running at http://localhost:${PORT}`);
});