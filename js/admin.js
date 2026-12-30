(function () {
  async function init() {
    const config = window.CAMAFLIX_CONFIG;
    if (!config) return;

    const elements = {
      authPanel: document.querySelector("#admin-auth"),
      loginForm: document.querySelector("#admin-login-form"),
      email: document.querySelector("#admin-email"),
      password: document.querySelector("#admin-password"),
      authStatus: document.querySelector("#admin-auth-status"),
      dashboard: document.querySelector("#admin-dashboard"),
      tabs: Array.from(document.querySelectorAll("[data-entity]")),
      record: document.querySelector("#admin-record"),
      form: document.querySelector("#admin-form"),
      id: document.querySelector("#admin-id"),
      title: document.querySelector("#admin-title"),
      slug: document.querySelector("#admin-slug"),
      year: document.querySelector("#admin-year"),
      description: document.querySelector("#admin-description"),
      poster: document.querySelector("#admin-poster"),
      backdrop: document.querySelector("#admin-backdrop"),
      genre: document.querySelector("#admin-genre"),
      country: document.querySelector("#admin-country"),
      interpreter: document.querySelector("#admin-interpreter"),
      videoUrl: document.querySelector("#admin-video-url"),
      videoUrl2: document.querySelector("#admin-video-url-2"),
      seriesId: document.querySelector("#admin-series-id"),
      season: document.querySelector("#admin-season"),
      episode: document.querySelector("#admin-episode"),
      save: document.querySelector("#admin-save"),
      newRecord: document.querySelector("#admin-new"),
      signOut: document.querySelector("#admin-sign-out"),
      status: document.querySelector("#admin-status")
    };

    const tokenKey = "camaflix.admin.token";
    const userKey = "camaflix.admin.user";
    let accessToken = window.sessionStorage.getItem(tokenKey) || "";
    let currentUser = null;
    let currentEntity = "movies";
    let records = [];

    function isConfigured() {
      const url = config.supabase.url || "";
      const key = config.supabase.anonKey || "";
      return Boolean(url && key && !url.includes("YOUR-PROJECT-REF") && !key.includes("YOUR_"));
    }

    function setAuthStatus(message, isError) {
      if (!elements.authStatus) return;
      elements.authStatus.textContent = message;
      elements.authStatus.classList.toggle("admin-status-error", Boolean(isError));
    }

    function setStatus(message, isError) {
      if (!elements.status) return;
      elements.status.textContent = message;
      elements.status.classList.toggle("admin-status-error", Boolean(isError));
    }

    function clearSession() {
      accessToken = "";
      currentUser = null;
      window.sessionStorage.removeItem(tokenKey);
      window.sessionStorage.removeItem(userKey);
    }

    function showAuth() {
      elements.authPanel.hidden = false;
      elements.dashboard.hidden = true;
    }

    function showDashboard() {
      elements.authPanel.hidden = true;
      elements.dashboard.hidden = false;
      loadRecords();
    }

    async function parseResponse(response) {
      const text = await response.text();
      let data = null;
      if (text) {
        try {
          data = JSON.parse(text);
        } catch (error) {
          data = { message: text };
        }
      }
      if (!response.ok) {
        const message = data && (data.error_description || data.msg || data.message) ? data.error_description || data.msg || data.message : `Request failed with status ${response.status}`;
        throw new Error(message);
      }
      return data;
    }

    async function restRequest(table, params, options) {
      const settings = options || {};
      const url = new URL(`${config.supabase.url.replace(/\/$/, "")}/rest/v1/${table}`);
      url.searchParams.set("select", "*");
      Object.entries(params || {}).forEach(([key, value]) => url.searchParams.set(key, value));
      const headers = {
        Accept: "application/json",
        apikey: config.supabase.anonKey,
        Authorization: `Bearer ${accessToken}`,
        ...(settings.headers || {})
      };
      if (settings.body) headers["Content-Type"] = "application/json";
      const response = await window.fetch(url.toString(), {
        method: settings.method || "GET",
        headers,
        body: settings.body
      });
      return parseResponse(response);
    }

    async function verifyOwner(user) {
      if (!user || !user.id) return false;
      const metadataRole = user.app_metadata && user.app_metadata.role;
      if (metadataRole === "owner" || metadataRole === "admin") return true;
      const profiles = await restRequest(config.tables.profiles, { id: `eq.${user.id}`, select: "role" });
      return Array.isArray(profiles) && profiles.some((profile) => profile.role === "owner" || profile.role === "admin");
    }

    async function signIn(event) {
      event.preventDefault();
      if (!isConfigured()) {
        setAuthStatus("Replace the Supabase URL and anon key placeholders in js/config.js first.", true);
        return;
      }
      setAuthStatus("Signing in...", false);
      try {
        const url = `${config.supabase.url.replace(/\/$/, "")}/auth/v1/token?grant_type=password`;
        const response = await window.fetch(url, {
          method: "POST",
          headers: {
            apikey: config.supabase.anonKey,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ email: elements.email.value.trim(), password: elements.password.value })
        });
        const data = await parseResponse(response);
        if (!data || !data.access_token || !data.user) throw new Error("Supabase did not return a session");
        accessToken = data.access_token;
        currentUser = data.user;
        window.sessionStorage.setItem(tokenKey, accessToken);
        window.sessionStorage.setItem(userKey, JSON.stringify(currentUser));
        const allowed = await verifyOwner(currentUser);
        if (!allowed) throw new Error("This account does not have an owner or admin role");
        elements.password.value = "";
        setAuthStatus("", false);
        showDashboard();
      } catch (error) {
        clearSession();
        showAuth();
        setAuthStatus(error.message, true);
      }
    }

    function toggleEntityFields() {
      const isEpisode = currentEntity === "episodes";
      const movieOnly = [elements.slug, elements.year, elements.description, elements.poster, elements.backdrop, elements.genre, elements.country, elements.interpreter];
      const episodeOnly = [elements.seriesId, elements.season, elements.episode];
      movieOnly.forEach((input) => {
        const field = input.closest(".field");
        if (field) field.hidden = isEpisode;
      });
      episodeOnly.forEach((input) => {
        const field = input.closest(".field");
        if (field) field.hidden = !isEpisode;
      });
    }

    function recordLabel(record) {
      if (currentEntity === "episodes") {
        return `${record.title || "Episode"} · ${record.series_id || "series"} · S${record.season || 1}E${record.episode || 1}`;
      }
      return `${record.title || "Untitled"}${record.year ? ` (${record.year})` : ""}`;
    }

    function renderRecordOptions() {
      elements.record.innerHTML = "";
      elements.record.add(new Option("New record", ""));
      records.forEach((record) => elements.record.add(new Option(recordLabel(record), String(record.id))));
    }

    async function loadRecords() {
      setStatus("Loading records...", false);
      try {
        const result = await restRequest(config.tables[currentEntity], {});
        records = Array.isArray(result) ? result : [];
        renderRecordOptions();
        setStatus(`${records.length} records loaded.`, false);
      } catch (error) {
        records = [];
        renderRecordOptions();
        setStatus(error.message, true);
      }
    }

    function fillForm(record) {
      elements.form.reset();
      elements.id.value = record ? record.id : "";
      elements.title.value = record && record.title ? record.title : "";
      elements.slug.value = record && record.slug ? record.slug : "";
      elements.year.value = record && record.year ? record.year : "";
      elements.description.value = record && record.description ? record.description : "";
      elements.poster.value = record && record.poster ? record.poster : "";
      elements.backdrop.value = record && record.backdrop ? record.backdrop : "";
      elements.genre.value = record && Array.isArray(record.genre) ? record.genre.join(", ") : record && record.genre ? record.genre : "";
      elements.country.value = record && record.country ? record.country : "";
      elements.interpreter.value = record && record.interpreter ? record.interpreter : "";
      elements.videoUrl.value = record && record.video_url ? record.video_url : "";
      elements.videoUrl2.value = record && record.video_url_2 ? record.video_url_2 : "";
      elements.seriesId.value = record && record.series_id ? record.series_id : "";
      elements.season.value = record && record.season ? record.season : "";
      elements.episode.value = record && record.episode ? record.episode : "";
      toggleEntityFields();
    }

    function switchEntity(entity) {
      currentEntity = entity;
      elements.tabs.forEach((tab) => tab.classList.toggle("admin-tab-active", tab.dataset.entity === entity));
      fillForm(null);
      elements.record.value = "";
      loadRecords();
    }

    function payloadFromForm() {
      if (currentEntity === "episodes") {
        return {
          series_id: elements.seriesId.value.trim(),
          season: Number(elements.season.value) || 1,
          episode: Number(elements.episode.value) || 1,
          title: elements.title.value.trim(),
          video_url: elements.videoUrl.value.trim(),
          video_url_2: elements.videoUrl2.value.trim()
        };
      }
      return {
        title: elements.title.value.trim(),
        slug: elements.slug.value.trim(),
        description: elements.description.value.trim(),
        poster: elements.poster.value.trim(),
        backdrop: elements.backdrop.value.trim(),
        year: elements.year.value ? Number(elements.year.value) : null,
        genre: elements.genre.value.trim(),
        country: elements.country.value.trim(),
        interpreter: elements.interpreter.value.trim(),
        video_url: elements.videoUrl.value.trim(),
        video_url_2: elements.videoUrl2.value.trim()
      };
    }

    async function saveRecord(event) {
      event.preventDefault();
      if (!accessToken) return;
      const id = elements.id.value;
      setStatus("Saving record...", false);
      try {
        await restRequest(config.tables[currentEntity], id ? { id: `eq.${id}` } : {}, {
          method: id ? "PATCH" : "POST",
          body: JSON.stringify(payloadFromForm()),
          headers: { Prefer: "return=representation" }
        });
        fillForm(null);
        elements.record.value = "";
        await loadRecords();
        setStatus("Record saved.", false);
      } catch (error) {
        setStatus(error.message, true);
      }
    }

    async function signOut() {
      clearSession();
      fillForm(null);
      showAuth();
      setAuthStatus("Signed out.", false);
    }

    elements.loginForm.addEventListener("submit", signIn);
    elements.form.addEventListener("submit", saveRecord);
    elements.record.addEventListener("change", () => {
      const record = records.find((item) => String(item.id) === elements.record.value);
      fillForm(record || null);
    });
    elements.tabs.forEach((tab) => tab.addEventListener("click", () => switchEntity(tab.dataset.entity)));
    elements.newRecord.addEventListener("click", () => {
      fillForm(null);
      elements.record.value = "";
    });
    elements.signOut.addEventListener("click", signOut);
    toggleEntityFields();

    if (!accessToken) {
      showAuth();
      return;
    }
    try {
      currentUser = JSON.parse(window.sessionStorage.getItem(userKey) || "null");
      const allowed = await verifyOwner(currentUser);
      if (!allowed) throw new Error("Owner session is no longer authorized");
      showDashboard();
    } catch (error) {
      clearSession();
      showAuth();
      setAuthStatus("Your owner session expired. Please sign in again.", true);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
