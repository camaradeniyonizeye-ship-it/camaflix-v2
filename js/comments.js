(function () {
  const config = window.CAMAFLIX_CONFIG || {};
  const api = window.CamaflixAPI;
  const tables = config.tables || config.TABLES || {};
  const tableName = tables.COMMENTS || tables.comments || "comments";
  const schemaFallbackStatuses = new Set([400, 404, 405]);

  function escapeHTML(value) {
    return String(value === undefined || value === null ? "" : value).replace(/[&<>"']/g, (character) => {
      const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
      return entities[character];
    });
  }

  function icon(name) {
    if (window.CamaflixNav && typeof window.CamaflixNav.icon === "function") return window.CamaflixNav.icon(name);
    return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><use href="#icon-${name}"></use></svg>`;
  }

  function normalizeContext(context) {
    const source = context || {};
    const requestedType = source.type || source.media_type;
    const type = requestedType === "series" || requestedType === "tv" ? "series" : "movie";
    const id = String(source.id || source.item_id || source.itemId || source.slug || "").trim();
    const title = String(source.title || source.name || id || "").trim();
    return { type, id, title };
  }

  function contextForItem(item) {
    const source = item || {};
    return normalizeContext({
      type: source.type,
      id: source.id || source.slug,
      title: source.title || source.name
    });
  }

  function cacheKey(context) {
    const ctx = normalizeContext(context);
    return `${config.commentCacheKey || "camaflix.comments.v1"}:${ctx.type}:${ctx.id}`;
  }

  function storage() {
    try {
      return window.sessionStorage;
    } catch (error) {
      return null;
    }
  }

  function readCache(context, allowStale) {
    const store = storage();
    if (!store) return null;
    try {
      const raw = store.getItem(cacheKey(context));
      if (!raw) return null;
      const entry = JSON.parse(raw);
      if (!entry || typeof entry.timestamp !== "number" || !Array.isArray(entry.comments)) return null;
      const ttl = Number(config.commentCacheTTL) || 5 * 60 * 1000;
      if (!allowStale && Date.now() - entry.timestamp >= ttl) return null;
      return entry.comments;
    } catch (error) {
      return null;
    }
  }

  function writeCache(context, comments) {
    const store = storage();
    if (!store) return;
    try {
      store.setItem(cacheKey(context), JSON.stringify({ timestamp: Date.now(), comments }));
    } catch (error) {
      return;
    }
  }

  function configured() {
    if (api && typeof api.isSupabaseConfigured === "function") return api.isSupabaseConfigured();
    const supabase = config.supabase || {};
    return Boolean(supabase.url && supabase.anonKey && !String(supabase.url).includes("YOUR-PROJECT-REF") && !String(supabase.anonKey).includes("YOUR_"));
  }

  function requestError(message, status) {
    const error = new Error(message);
    error.status = Number(status) || 0;
    return error;
  }

  async function request(params, options) {
    if (!configured()) throw requestError("Comments are not configured yet.", 0);
    const settings = options || {};
    const supabase = config.supabase || {};
    const url = new URL(`${String(supabase.url).replace(/\/+$/, "")}/rest/v1/${tableName}`);
    url.searchParams.set("select", "*");
    Object.entries(params || {}).forEach(([key, value]) => url.searchParams.set(key, String(value)));
    const headers = {
      Accept: "application/json",
      apikey: supabase.anonKey,
      Authorization: `Bearer ${supabase.anonKey}`
    };
    if (settings.method === "POST") {
      headers["Content-Type"] = "application/json";
      headers.Prefer = "return=representation";
    }
    const response = await window.fetch(url.toString(), {
      method: settings.method || "GET",
      headers,
      body: settings.body ? JSON.stringify(settings.body) : undefined
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch (error) {
      payload = null;
    }
    return { response, payload };
  }

  function normalizeComment(row, context) {
    const ctx = normalizeContext(context);
    const source = row && typeof row === "object" ? row : {};
    const rowType = source.media_type ? String(source.media_type) : "";
    const rowId = source.item_id !== undefined && source.item_id !== null ? String(source.item_id) : "";
    const hasPrimaryIdentity = Boolean(rowType || rowId);
    if (hasPrimaryIdentity && ((rowType && rowType !== ctx.type) || (rowId && rowId !== ctx.id))) return null;
    const legacyMovie = source.movie ? String(source.movie) : "";
    if (!hasPrimaryIdentity && legacyMovie && legacyMovie !== ctx.title && legacyMovie !== ctx.id) return null;
    const createdAt = String(source.created_at || source.createdAt || "");
    const text = String(source.text ?? source.body ?? source.comment ?? "");
    if (!text.trim()) return null;
    return {
      id: String(source.id !== undefined && source.id !== null ? source.id : `${ctx.type}-${ctx.id}-${createdAt}`),
      media_type: rowType || ctx.type,
      item_id: rowId || ctx.id,
      movie: legacyMovie,
      name: String(source.name || "Viewer").trim() || "Viewer",
      text,
      parent: source.parent === undefined || source.parent === null ? null : String(source.parent),
      is_pinned: Boolean(source.is_pinned || source.is_global_pinned),
      created_at: createdAt
    };
  }

  async function readRows(context) {
    const ctx = normalizeContext(context);
    const primary = await request({
      media_type: `eq.${ctx.type}`,
      item_id: `eq.${ctx.id}`,
      order: "created_at.desc",
      limit: "500"
    });
    if (primary.response.ok) return Array.isArray(primary.payload) ? primary.payload : [];
    if (!schemaFallbackStatuses.has(primary.response.status)) {
      throw requestError(`Comments request failed with status ${primary.response.status}`, primary.response.status);
    }
    const legacy = await request({
      movie: `eq.${ctx.title}`,
      order: "created_at.desc",
      limit: "500"
    });
    if (legacy.response.ok) return Array.isArray(legacy.payload) ? legacy.payload : [];
    throw requestError(`Comments request failed with status ${legacy.response.status}`, legacy.response.status);
  }

  async function loadComments(context) {
    const ctx = normalizeContext(context);
    if (!ctx.id) throw requestError("No title was selected for comments.", 0);
    const cached = readCache(ctx);
    if (cached) return cached;
    try {
      const rows = await readRows(ctx);
      const comments = rows.map((row) => normalizeComment(row, ctx)).filter(Boolean);
      comments.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
      writeCache(ctx, comments);
      return comments;
    } catch (error) {
      const stale = readCache(ctx, true);
      if (stale) return stale;
      throw error;
    }
  }

  function validateComment(values, existing) {
    const name = String(values && values.name || "").trim();
    const text = String(values && values.text || "").trim();
    const parent = values && values.parent ? String(values.parent) : null;
    if (!name) return { valid: false, message: "Please enter your name." };
    if (name.length > 80) return { valid: false, message: "Name must be 80 characters or fewer." };
    if (!text) return { valid: false, message: "Please write a comment." };
    if (text.length > 2000) return { valid: false, message: "Comment must be 2,000 characters or fewer." };
    const links = text.match(/https?:\/\//gi) || [];
    const words = text.toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const repeatedWord = words.length >= 8 && words.every((word) => word === words[0]);
    if (links.length > 2 || /(.)\1{14,}/i.test(text.replace(/\s/g, "")) || repeatedWord) {
      return { valid: false, message: "Please avoid repeated text or excessive links." };
    }
    const normalized = text.toLocaleLowerCase().replace(/\s+/g, " ");
    const duplicate = (existing || []).some((comment) => {
      const age = Date.now() - new Date(comment.created_at || 0).getTime();
      return age >= 0 && age < (Number(config.commentCacheTTL) || 5 * 60 * 1000)
        && String(comment.name || "").trim().toLocaleLowerCase() === name.toLocaleLowerCase()
        && String(comment.text || "").trim().toLocaleLowerCase().replace(/\s+/g, " ") === normalized;
    });
    if (duplicate) return { valid: false, message: "You already posted this comment recently." };
    return { valid: true, name, text, parent };
  }

  async function postComment(context, values) {
    const ctx = normalizeContext(context);
    if (!ctx.id || !ctx.title) throw requestError("No title was selected for comments.", 0);
    const validation = validateComment(values, readCache(ctx) || []);
    if (!validation.valid) throw requestError(validation.message, 422);
    const primaryBody = {
      media_type: ctx.type,
      item_id: ctx.id,
      name: validation.name,
      text: validation.text
    };
    if (validation.parent) primaryBody.parent = validation.parent;
    let result = await request({}, { method: "POST", body: primaryBody });
    if (!result.response.ok && schemaFallbackStatuses.has(result.response.status)) {
      const legacyBody = { movie: ctx.title, name: validation.name, text: validation.text };
      if (validation.parent) legacyBody.parent = validation.parent;
      result = await request({}, { method: "POST", body: legacyBody });
      if (!result.response.ok && schemaFallbackStatuses.has(result.response.status)) {
        result = await request({}, { method: "POST", body: { movie: ctx.title, name: validation.name, body: validation.text } });
      }
    }
    if (!result.response.ok) {
      throw requestError(`Comment could not be posted with status ${result.response.status}`, result.response.status);
    }
    const rows = Array.isArray(result.payload) ? result.payload : result.payload && typeof result.payload === "object" ? [result.payload] : [];
    const comment = rows.length ? normalizeComment(rows[0], ctx) : null;
    const saved = comment || normalizeComment(Object.assign({ id: Date.now(), created_at: new Date().toISOString() }, primaryBody), ctx);
    const existing = readCache(ctx) || [];
    writeCache(ctx, [saved].concat(existing.filter((entry) => String(entry.id) !== String(saved.id))));
    return saved;
  }

  function timeAgo(value) {
    const date = new Date(value);
    const time = date.getTime();
    if (!Number.isFinite(time)) return "";
    const elapsed = Math.max(0, Date.now() - time);
    const minutes = Math.floor(elapsed / 60000);
    if (minutes < 1) return "Just now";
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 30) return `${days}d ago`;
    return date.toLocaleDateString();
  }

  function commentMarkup(comment) {
    const reply = comment.id ? `<button class="comment-reply-button" type="button" data-comment-reply="${escapeHTML(comment.id)}">Reply</button>` : "";
    const pinned = comment.is_pinned ? '<span class="comment-pinned">Pinned</span>' : "";
    return `<article class="comment-card">
      <div class="comment-card-header">
        <span class="comment-avatar">${icon("user")}</span>
        <div class="comment-author"><strong>${escapeHTML(comment.name)}</strong><span>${escapeHTML(timeAgo(comment.created_at))}</span></div>
        ${pinned}
      </div>
      <p class="comment-text">${escapeHTML(comment.text)}</p>
      <div class="comment-card-footer">${icon("comment")}<span>Viewer comment</span>${reply}</div>
    </article>`;
  }

  function mount(item) {
    const section = document.querySelector("#comments-section");
    if (!section || !item) return Promise.resolve([]);
    const context = contextForItem(item);
    const form = document.querySelector("#comment-form");
    const list = document.querySelector("#comment-list");
    const status = document.querySelector("#comment-status");
    const count = document.querySelector("#comments-count");
    const nameInput = document.querySelector("#comment-name");
    const textInput = document.querySelector("#comment-text");
    const parentInput = document.querySelector("#comment-parent");
    const cancelReply = document.querySelector("#cancel-comment-reply");
    const submit = form && form.querySelector("button[type='submit']");
    let currentComments = [];
    let active = true;

    section.hidden = false;
    if (count) count.textContent = "Loading...";
    if (status) status.textContent = "Loading comments...";
    if (list) list.innerHTML = `<div class="comments-loading">${icon("comment")}<span>Loading comments...</span></div>`;

    function renderComments() {
      if (!active) return;
      const sorted = currentComments.slice().sort((a, b) => Number(b.is_pinned) - Number(a.is_pinned) || String(b.created_at).localeCompare(String(a.created_at)));
      if (count) count.textContent = String(currentComments.length);
      if (list) {
        list.innerHTML = sorted.length
          ? sorted.map(commentMarkup).join("")
          : `<div class="comments-empty">${icon("comment")}<p>No comments yet. Start the conversation.</p></div>`;
      }
    }

    function resetReply() {
      if (parentInput) parentInput.value = "";
      if (cancelReply) cancelReply.hidden = true;
    }

    if (form) {
      form.onsubmit = async (event) => {
        event.preventDefault();
        if (!active || !submit || submit.disabled) return;
        const values = {
          name: nameInput ? nameInput.value : "",
          text: textInput ? textInput.value : "",
          parent: parentInput ? parentInput.value : ""
        };
        const validation = validateComment(values, currentComments);
        if (!validation.valid) {
          if (status) status.textContent = validation.message;
          if (!String(values.name || "").trim() && nameInput) nameInput.focus();
          else if (textInput) textInput.focus();
          return;
        }
        submit.disabled = true;
        if (status) status.textContent = "Posting comment...";
        try {
          const saved = await postComment(context, values);
          if (!active) return;
          currentComments = [saved].concat(currentComments.filter((entry) => String(entry.id) !== String(saved.id)));
          renderComments();
          form.reset();
          resetReply();
          if (status) status.textContent = "Comment posted.";
        } catch (error) {
          if (active && status) status.textContent = error.message || "Comment could not be posted. Please try again.";
        } finally {
          if (submit) submit.disabled = false;
        }
      };
    }

    if (list) {
      list.onclick = (event) => {
        const button = event.target.closest("[data-comment-reply]");
        if (!button || !textInput) return;
        if (parentInput) parentInput.value = button.dataset.commentReply;
        if (cancelReply) cancelReply.hidden = false;
        if (status) status.textContent = "Replying to this comment.";
        textInput.focus();
      };
    }
    if (cancelReply) cancelReply.addEventListener("click", resetReply);

    return loadComments(context).then((comments) => {
      if (!active) return comments;
      currentComments = comments;
      renderComments();
      if (status) status.textContent = comments.length ? "" : "Be the first to comment.";
      return comments;
    }).catch((error) => {
      if (!active) return [];
      currentComments = readCache(context, true) || [];
      renderComments();
      if (status) status.textContent = error.message || "Comments are unavailable right now.";
      return currentComments;
    });
  }

  window.CamaflixComments = Object.freeze({
    mount,
    load: loadComments,
    post: postComment,
    contextForItem,
    normalizeComment,
    validateComment,
    timeAgo,
    readCache
  });
})();
