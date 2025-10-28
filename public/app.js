const state = {
  token: null,
  user: null,
  transactions: [],
};

// ---------- Utils
const fmtBRL = (n) => (n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function $(sel){ return document.querySelector(sel); }
function setActive(route){
  document.querySelectorAll('.menu a[data-route]').forEach(a => {
    a.classList.toggle('active', a.dataset.route === route);
  });
}

function show(sectionId){
  ["welcome","auth","dashboard","perfil","tutorial","contato"].forEach(id => {
    const el = document.getElementById(id);
    if(!el) return;
    el.classList.toggle("hidden", id !== sectionId);
  });
}

function api(path, opts={}){
  const headers = opts.headers || {};
  if(state.token) headers["Authorization"] = "Bearer " + state.token;
  const init = Object.assign({ headers: { "Content-Type": "application/json", ...headers }}, opts);
  return fetch(path, init).then(async res => {
    const data = await res.json().catch(() => ({}));
    if(!res.ok) throw new Error(data.error || "Erro de rede");
    return data;
  });
}

function drawChart(){
  const canvas = $("#chart");
  if(!canvas) return;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0,0,canvas.width,canvas.height);

  // Prepare data (cumulative balance per date)
  const sorted = [...state.transactions].sort((a,b)=> a.date.localeCompare(b.date));
  let sum = 0;
  const points = [];
  sorted.forEach(t => {
    sum += t.type === "in" ? Number(t.amount) : -Number(t.amount);
    points.push({ date: t.date, value: sum });
  });

  // If no data, draw baseline
  if(points.length === 0){
    ctx.fillStyle = "#8aa0b5";
    ctx.font = "14px system-ui";
    ctx.fillText("Sem dados ainda. Adicione transações.", 20, 40);
    return;
  }

  const padding = { left: 50, right: 20, top: 20, bottom: 30 };
  const W = canvas.width, H = canvas.height;
  const chartW = W - padding.left - padding.right;
  const chartH = H - padding.top - padding.bottom;

  const vals = points.map(p=>p.value);
  const minV = Math.min(0, ...vals);
  const maxV = Math.max(...vals);
  const range = (maxV - minV) || 1;

  // x scale evenly spaced
  const stepX = chartW / Math.max(1, points.length - 1);

  // axes
  ctx.strokeStyle = "#233142";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padding.left, padding.top);
  ctx.lineTo(padding.left, padding.top + chartH);
  ctx.lineTo(padding.left + chartW, padding.top + chartH);
  ctx.stroke();

  // y ticks
  ctx.fillStyle = "#8aa0b5";
  ctx.font = "12px system-ui";
  const ticks = 4;
  for(let i=0;i<=ticks;i++){
    const yVal = minV + (range * i / ticks);
    const y = padding.top + chartH - ((yVal - minV) / range) * chartH;
    ctx.fillText(fmtBRL(yVal), 4, y+4);
    ctx.strokeStyle = "rgba(35,49,66,0.35)";
    ctx.beginPath();
    ctx.moveTo(padding.left, y);
    ctx.lineTo(padding.left + chartW, y);
    ctx.stroke();
  }

  // line
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#2dd4bf";
  ctx.beginPath();
  points.forEach((p, i) => {
    const x = padding.left + stepX * i;
    const y = padding.top + chartH - ((p.value - minV) / range) * chartH;
    if(i===0) ctx.moveTo(x,y); else ctx.lineTo(x,y);
  });
  ctx.stroke();

  // last value dot
  const last = points[points.length - 1];
  const lastX = padding.left + stepX * (points.length - 1);
  const lastY = padding.top + chartH - ((last.value - minV) / range) * chartH;
  ctx.fillStyle = "#2dd4bf";
  ctx.beginPath();
  ctx.arc(lastX, lastY, 4, 0, Math.PI*2);
  ctx.fill();
}

function renderTransactions(){
  const tbody = $("#txTable tbody");
  tbody.innerHTML = "";

  let totalIn = 0, totalOut = 0;
  state.transactions.forEach(t => {
    if(t.type === "in") totalIn += Number(t.amount);
    else totalOut += Number(t.amount);

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${t.date}</td>
      <td><span class="badge ${t.type}">${t.type === "in" ? "Entrada" : "Saída"}</span></td>
      <td>${fmtBRL(Number(t.amount))}</td>
      <td>${t.note || ""}</td>
      <td class="center">
        <button class="small" data-edit="${t.id}">Editar</button>
        <button class="danger small" data-del="${t.id}">Excluir</button>
      </td>
    `;
    tbody.appendChild(tr);
  });

  $("#totalIn").textContent = fmtBRL(totalIn);
  $("#totalOut").textContent = fmtBRL(totalOut);
  $("#saldoAtual").textContent = fmtBRL(totalIn - totalOut);

  // Bind delete/edit
  tbody.querySelectorAll("button[data-del]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const id = btn.getAttribute("data-del");
      if(!confirm("Excluir esta transação?")) return;
      try{
        await api(`/api/transactions/${id}`, { method: "DELETE" });
        await loadTransactions();
      }catch(e){ alert(e.message); }
    });
  });
  tbody.querySelectorAll("button[data-edit]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const id = btn.getAttribute("data-edit");
      const t = state.transactions.find(x=>x.id===id);
      if(!t) return;
      const novoValor = prompt("Novo valor (R$):", t.amount);
      if(novoValor === null) return;
      const novoTipo = prompt("Tipo (in/out):", t.type);
      if(novoTipo === null) return;
      const novaData = prompt("Data (YYYY-MM-DD):", t.date);
      const novaNote = prompt("Descrição:", t.note || "");
      try{
        await api(`/api/transactions/${id}`, {
          method: "PUT",
          body: JSON.stringify({ amount: Number(novoValor), type: novoTipo, date: novaData, note: novaNote })
        });
        await loadTransactions();
      }catch(e){ alert(e.message); }
    });
  });

  drawChart();
}

async function loadMe(){
  try{
    const { user } = await api("/api/me");
    state.user = user;
    $("#authLink").textContent = "Sair";
    $("#profileName").value = user.name || "";
    $("#profileEmail").value = user.email || "";
    $("#avatarImg").src = user.avatar_url || "/uploads/default-avatar.png";
  }catch(e){
    state.user = null;
    state.token = null;
    localStorage.removeItem("token");
    $("#authLink").textContent = "Entrar";
  }
}

async function loadTransactions(){
  try{
    const { transactions } = await api("/api/transactions");
    state.transactions = transactions || [];
    renderTransactions();
  }catch(e){
    console.error(e);
  }
}

// ---------- Event bindings
document.addEventListener("DOMContentLoaded", async () => {
  $("#year").textContent = new Date().getFullYear();

  // Restore token
  const saved = localStorage.getItem("token");
  if(saved){
    state.token = saved;
    await loadMe();
    if(state.user){
      await loadTransactions();
      setActive("dashboard");
      show("dashboard");
      $("#welcome").classList.add("hidden");
    }
  }

  // Navbar routes
  document.querySelectorAll('.menu a[data-route]').forEach(a => {
    a.addEventListener("click", async (e) => {
      e.preventDefault();
      const route = a.dataset.route;
      if(!state.user && route !== "tutorial" && route !== "contato"){
        // force login for private areas
        setActive(null);
        show("auth");
        return;
      }
      setActive(route);
      show(route);
      if(route === "dashboard") drawChart();
    });
  });

  // Auth link (Entrar/Sair)
  $("#authLink").addEventListener("click", async (e) => {
    e.preventDefault();
    if(state.user){
      // logout
      state.user = null;
      state.token = null;
      localStorage.removeItem("token");
      $("#authLink").textContent = "Entrar";
      setActive(null);
      show("auth");
      document.getElementById("welcome").classList.remove("hidden");
    }else{
      setActive(null);
      show("auth");
    }
  });

  // Forms
  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = $("#loginEmail").value.trim();
    const password = $("#loginPassword").value;
    try{
      const { token, user } = await api("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
      state.token = token; state.user = user;
      localStorage.setItem("token", token);
      $("#authLink").textContent = "Sair";
      await loadTransactions();
      setActive("dashboard");
      show("dashboard");
      $("#welcome").classList.add("hidden");
    }catch(err){ alert(err.message); }
  });

  $("#registerForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = $("#regName").value.trim();
    const email = $("#regEmail").value.trim();
    const password = $("#regPassword").value;
    try{
      const { token, user } = await api("/api/auth/register", { method: "POST", body: JSON.stringify({ name, email, password }) });
      state.token = token; state.user = user;
      localStorage.setItem("token", token);
      $("#authLink").textContent = "Sair";
      await loadTransactions();
      setActive("dashboard");
      show("dashboard");
      $("#welcome").classList.add("hidden");
    }catch(err){ alert(err.message); }
  });

  $("#txForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const type = $("#txType").value;
    const amount = Number($("#txAmount").value);
    const date = $("#txDate").value || new Date().toISOString().slice(0,10);
    const note = $("#txNote").value;
    try{
      await api("/api/transactions", { method: "POST", body: JSON.stringify({ type, amount, date, note }) });
      $("#txAmount").value = "";
      $("#txNote").value = "";
      await loadTransactions();
    }catch(err){ alert(err.message); }
  });

  $("#saveProfileBtn").addEventListener("click", async () => {
    try{
      const name = $("#profileName").value.trim();
      await api("/api/me", { method: "PUT", body: JSON.stringify({ name }) });
      const file = $("#profileAvatar").files[0];
      if(file){
        const fd = new FormData();
        fd.append("avatar", file);
        // Avoid JSON header for multipart
        await fetch("/api/me/avatar", { method: "POST", headers: { Authorization: "Bearer " + state.token }, body: fd })
          .then(async r => {
            const data = await r.json();
            if(!r.ok) throw new Error(data.error || "Falha no upload");
            return data;
          });
      }
      await loadMe();
      alert("Perfil atualizado!");
    }catch(e){ alert(e.message); }
  });
});
