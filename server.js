import express from "express";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import multer from "multer";
import { nanoid } from "nanoid";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || "dev-secret-change-me";

// Paths
const DATA_DIR = path.join(__dirname, "data");
const USERS_FILE = path.join(DATA_DIR, "users.json");
const TX_FILE = path.join(DATA_DIR, "transactions.json");
const PUBLIC_DIR = path.join(__dirname, "public");
const UPLOADS_DIR = path.join(PUBLIC_DIR, "uploads");

// Ensure folders exist
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(PUBLIC_DIR)) fs.mkdirSync(PUBLIC_DIR, { recursive: true });
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
if (!fs.existsSync(USERS_FILE)) fs.writeFileSync(USERS_FILE, "[]");
if (!fs.existsSync(TX_FILE)) fs.writeFileSync(TX_FILE, "[]");

app.use(express.json({ limit: "5mb" }));
app.use(express.urlencoded({ extended: true }));

// Static
app.use(express.static(PUBLIC_DIR));
app.use("/uploads", express.static(UPLOADS_DIR));

// Helpers
function readJSON(fp) {
  try {
    const raw = fs.readFileSync(fp, "utf-8");
    return JSON.parse(raw || "[]");
  } catch (e) {
    console.error("readJSON error", e);
    return [];
  }
}
function writeJSON(fp, data) {
  fs.writeFileSync(fp, JSON.stringify(data, null, 2), "utf-8");
}
function sanitizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}
function publicUser(u) {
  // Never expose password hash
  const { password_hash, ...rest } = u;
  return rest;
}

// Auth middleware
function auth(req, res, next) {
  const authHeader = req.headers["authorization"] || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Token ausente" });
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const users = readJSON(USERS_FILE);
    const user = users.find(u => u.id === payload.sub);
    if (!user) return res.status(401).json({ error: "Usuário inválido" });
    req.user = user;
    next();
  } catch (e) {
    return res.status(401).json({ error: "Token inválido" });
  }
}

// Multer setup for avatar uploads
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, UPLOADS_DIR);
  },
  filename: function (req, file, cb) {
    const ext = path.extname(file.originalname || "").toLowerCase() || ".png";
    cb(null, req.user.id + ext);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 4 * 1024 * 1024 }, // 4MB
  fileFilter: (req, file, cb) => {
    const ok = /\.(png|jpg|jpeg|gif)$/i.test(file.originalname || "");
    if (!ok) return cb(new Error("Arquivo inválido. Use png/jpg/jpeg/gif."));
    cb(null, true);
  }
});

// Health
app.get("/api/health", (req, res) => res.json({ ok: true }));

// Auth: register
app.post("/api/auth/register", async (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name || !email || !password) {
    return res.status(400).json({ error: "Campos obrigatórios: name, email, password" });
  }
  const users = readJSON(USERS_FILE);
  const normEmail = sanitizeEmail(email);
  if (users.some(u => u.email === normEmail)) {
    return res.status(409).json({ error: "E-mail já cadastrado" });
  }
  const id = nanoid();
  const password_hash = await bcrypt.hash(password, 10);
  const user = {
    id,
    name: String(name).trim(),
    email: normEmail,
    password_hash,
    avatar_url: "/uploads/default-avatar.png",
    created_at: new Date().toISOString()
  };
  users.push(user);
  writeJSON(USERS_FILE, users);

  const token = jwt.sign({ sub: id }, JWT_SECRET, { expiresIn: "7d" });
  res.json({ token, user: publicUser(user) });
});

// Auth: login
app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: "Informe email e senha" });
  const users = readJSON(USERS_FILE);
  const user = users.find(u => u.email === sanitizeEmail(email));
  if (!user) return res.status(401).json({ error: "Credenciais inválidas" });
  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) return res.status(401).json({ error: "Credenciais inválidas" });

  const token = jwt.sign({ sub: user.id }, JWT_SECRET, { expiresIn: "7d" });
  res.json({ token, user: publicUser(user) });
});

// Me
app.get("/api/me", auth, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

app.put("/api/me", auth, (req, res) => {
  const { name } = req.body || {};
  if (!name) return res.status(400).json({ error: "Nome é obrigatório" });
  const users = readJSON(USERS_FILE);
  const idx = users.findIndex(u => u.id === req.user.id);
  if (idx === -1) return res.status(404).json({ error: "Usuário não encontrado" });
  users[idx].name = String(name).trim();
  // Email nunca é alterado aqui (requisito)
  writeJSON(USERS_FILE, users);
  res.json({ user: publicUser(users[idx]) });
});

app.post("/api/me/avatar", auth, upload.single("avatar"), (req, res) => {
  const users = readJSON(USERS_FILE);
  const idx = users.findIndex(u => u.id === req.user.id);
  if (idx === -1) return res.status(404).json({ error: "Usuário não encontrado" });
  const filename = req.file.filename;
  users[idx].avatar_url = "/uploads/" + filename;
  writeJSON(USERS_FILE, users);
  res.json({ user: publicUser(users[idx]) });
});

// Transactions (cash in/out)
app.get("/api/transactions", auth, (req, res) => {
  const all = readJSON(TX_FILE);
  const tx = all.filter(t => t.user_id === req.user.id).sort((a, b) => a.date.localeCompare(b.date));
  res.json({ transactions: tx });
});

app.post("/api/transactions", auth, (req, res) => {
  const { type, amount, date, note } = req.body || {};
  if (!type || !["in", "out"].includes(type)) return res.status(400).json({ error: "type deve ser 'in' ou 'out'" });
  const val = Number(amount);
  if (!Number.isFinite(val)) return res.status(400).json({ error: "amount inválido" });
  const when = date ? new Date(date) : new Date();
  if (isNaN(when.getTime())) return res.status(400).json({ error: "date inválida" });

  const all = readJSON(TX_FILE);
  const tx = {
    id: nanoid(),
    user_id: req.user.id,
    type,
    amount: val,
    date: when.toISOString().slice(0,10), // YYYY-MM-DD
    note: String(note || "").slice(0, 200)
  };
  all.push(tx);
  writeJSON(TX_FILE, all);
  res.json({ transaction: tx });
});

app.put("/api/transactions/:id", auth, (req, res) => {
  const { id } = req.params;
  const all = readJSON(TX_FILE);
  const idx = all.findIndex(t => t.id === id && t.user_id === req.user.id);
  if (idx === -1) return res.status(404).json({ error: "Transação não encontrada" });

  const { type, amount, date, note } = req.body || {};
  if (type && !["in", "out"].includes(type)) return res.status(400).json({ error: "type inválido" });
  if (amount !== undefined && !Number.isFinite(Number(amount))) return res.status(400).json({ error: "amount inválido" });
  if (date) {
    const when = new Date(date);
    if (isNaN(when.getTime())) return res.status(400).json({ error: "date inválida" });
    all[idx].date = when.toISOString().slice(0,10);
  }
  if (type) all[idx].type = type;
  if (amount !== undefined) all[idx].amount = Number(amount);
  if (note !== undefined) all[idx].note = String(note).slice(0,200);

  writeJSON(TX_FILE, all);
  res.json({ transaction: all[idx] });
});

app.delete("/api/transactions/:id", auth, (req, res) => {
  const { id } = req.params;
  const all = readJSON(TX_FILE);
  const before = all.length;
  const filtered = all.filter(t => !(t.id === id && t.user_id === req.user.id));
  if (filtered.length === before) return res.status(404).json({ error: "Transação não encontrada" });
  writeJSON(TX_FILE, filtered);
  res.json({ ok: true });
});

// SPA fallback
app.get("*", (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, "index.html"));
});

app.listen(PORT, () => {
  console.log(`InvestSimples rodando em http://localhost:${PORT}`);
});
