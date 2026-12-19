# Gemini photo classifier

The classifier uses the Gemini Developer API from the server only. Obtain an API key from Google AI Studio and add `GEMINI_API_KEY=...` to `server/.env` (or the project-root `.env`). Never put this key in client code or a `VITE_` variable. The server loads `server/.env` for this add-on; restart the API after changing it.

The default model is `gemini-2.5-flash`. Set `GEMINI_MODEL` in the server environment to use another model available to your API key.

Only authenticated household accounts can submit JPG, PNG, or WebP images up to 5 MB. Images are validated and held in memory only; RecycleConnect does not save them. They are sent to Google Gemini for classification. Results are suggestions, not authoritative recycling or hazardous-material guidance.
