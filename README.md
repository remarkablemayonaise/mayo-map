cp .env.example .env  # fill in ASSET_CODE / ASSET_ISSUER / MONGO_URI
npm install
node --env-file=.env server.js   # Node 20+
