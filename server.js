// Mayo signup: maps project username -> Stellar G address, checks trustline, upserts into Mongo.
const express = require('express');
const rateLimit = require('express-rate-limit');
const { MongoClient } = require('mongodb');
const { StrKey } = require('@stellar/stellar-sdk');

const {
  MONGO_URI = 'mongodb://localhost:27017',
  ASSET_CODE, ASSET_ISSUER, HORIZON_URL = 'https://horizon.stellar.org',
  VERIFY_MEMBERSHIP = 'true', PORT = 3000,
} = process.env;

// >>> EDIT: your pasted documents lost their field names, so map them here. <<<
// Pasted shape was: _id, credit, name, credit, address, 0, "id-string"
const F = { name: 'MemberName', address: 'StellarAddy' };

const PROJECTS = {
  milkyway: { label: 'MilkyWay@home', db: process.env.MILKYWAY_DB, coll: process.env.MILKYWAY_COLLECTION, url: 'https://milkyway.cs.rpi.edu/milkyway/team_display.php?teamid=179619' },
  einstein: { label: 'Einstein@Home', db: process.env.EINSTEIN_DB, coll: process.env.EINSTEIN_COLLECTION, url: 'https://einsteinathome.org/community/teams/229675/members' },
};

const app = express();
app.use(express.json({ limit: '10kb' }));
app.use(express.static('public'));
app.use('/api', rateLimit({ windowMs: 60_000, max: 20 }));

// One Mongo client, one collection per project (Einstein and MilkyWay are separate databases).
let client;
async function coll(project) {
  const p = PROJECTS[project];
  if (!p.db || !p.coll) throw new Error('DB/collection not configured for ' + project);
  client ||= await MongoClient.connect(MONGO_URI);
  return client.db(p.db).collection(p.coll);
}

async function hasTrustline(address) {
  const r = await fetch(`${HORIZON_URL}/accounts/${address}`);
  if (r.status === 404) return { ok: false, reason: 'Account not found/unfunded on Stellar.' };
  if (!r.ok) throw new Error('Horizon error ' + r.status);
  const acc = await r.json();
  const ok = acc.balances.some(b => b.asset_code === ASSET_CODE && b.asset_issuer === ASSET_ISSUER);
  return ok ? { ok } : { ok, reason: `No trustline to ${ASSET_CODE}. Add it in your wallet, then retry.` };
}

async function isMember(project, username) {
  if (project === 'milkyway') {
    const u = 'https://milkyway.cs.rpi.edu/milkyway/team_email_list.php?teamid=179619&xml=1';
    const r = await fetch(u);
    if (!r.ok) return false;
    const xml = await r.text();
    const esc = username.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\$&');
    return new RegExp(`<name>\\s*${esc}\\s*</name>`, 'i').test(xml);
  }

  if (project === 'einstein') {
    const c = await coll('einstein');
    const doc = await c.findOne(
      { [F.name]: { $regex: `^${username.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\$&')}$`, $options: 'i' } },
      { projection: { [F.name]: 1, apiID: 1 } }
    );

    if (!doc?.apiID) return false;

    const r = await fetch(`https://einsteinathome.org/userw.php?id=${encodeURIComponent(doc.apiID)}`);
    if (!r.ok) return false;

    const body = await r.text();

    const nameMatch = body.match(/for\s+([^<\r\n]+)/i);
    const teamMatch = body.match(/Team:\s*([^<\r\n]+)/i);

    if (!nameMatch || !teamMatch) return false;

    const liveName = nameMatch[1].trim();
    const team = teamMatch[1].trim();

    return liveName.toLowerCase() === username.toLowerCase()
      && team.toLowerCase() === 'mayocoin';
  }

  return false;
}

app.get('/api/projects', (_q, res) =>
  res.json(Object.entries(PROJECTS).map(([id, p]) => ({ id, label: p.label, url: p.url }))));

app.post('/api/check', async (req, res) => {
  try {
    const address = String(req.body.address || '').trim();
    if (!StrKey.isValidEd25519PublicKey(address)) return res.status(400).json({ ok: false, error: 'Not a valid G address.' });
    const t = await hasTrustline(address);
    res.json({ ok: t.ok, error: t.reason });
  } catch (e) { res.status(502).json({ ok: false, error: 'Could not reach Stellar network.' }); }
});

app.post('/api/register', async (req, res) => {
  try {
    const project = String(req.body.project || '');
    const username = String(req.body.username || '').trim();
    const address = String(req.body.address || '').trim();
    if (!PROJECTS[project]) return res.status(400).json({ error: 'Pick a project.' });
    if (!username || username.length > 64) return res.status(400).json({ error: 'Enter your username.' });
    if (!StrKey.isValidEd25519PublicKey(address)) return res.status(400).json({ error: 'Not a valid G address.' });

    if (VERIFY_MEMBERSHIP === 'true' && !(await isMember(project, username)))
      return res.status(400).json({ error: `"${username}" wasn't found on the ${PROJECTS[project].label} team page. Join the team first.` });

    const t = await hasTrustline(address);
    if (!t.ok) return res.status(400).json({ error: t.reason });

    const c = await coll(project);
    const esc = username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const existing = await c.findOne(
      { [F.name]: { $regex: `^${esc}$`, $options: 'i' } },
      { projection: { [F.name]: 1, [F.address]: 1 } }
    );

    if (existing) {
      return res.status(409).json({
        ok: false,
        error: 'This username is already registered. If you have changed your wallet address, please contact the administrator.'
      });
    }

    await c.insertOne({
      [F.name]: username,
      [F.address]: address
    });

    res.json({ ok: true, created: true });
  } catch (e) { console.error(e); res.status(500).json({ error: 'Server error, try again later.' }); }
});

app.listen(PORT, '127.0.0.1', () => console.log('Listening on ' + PORT));
