# Google Maps setup

The pickup map uses Google Maps when `VITE_GOOGLE_MAPS_API_KEY` is configured. Without a key, the existing OpenStreetMap picker remains available and opens centered on India.

1. In Google Cloud, enable the Maps JavaScript API and configure billing for the project.
2. Create an API key restricted to the Maps JavaScript API and allowed website referrers (for local development, `http://localhost:5173/*`; add your production domain before deploying).
3. Add `VITE_GOOGLE_MAPS_API_KEY=<your-restricted-key>` to `client/.env`. Vite exposes this key to the browser, so restrict its referrers and API access; never use an unrestricted server credential.
4. Restart the frontend development server.

The Google Maps picker opens at an India-wide zoom and updates the saved pickup coordinates when the map is clicked.
