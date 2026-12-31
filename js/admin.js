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
      posterFile: document.querySelector("#admin-poster-file"),
      posterStatus: document.querySelector("#admin-poster-upload-status"),
      avatar: document.querySelector("#admin-avatar"),
      avatarFile: document.querySelector("#admin-avatar-file"),
      avatarStatus: document.querySelector("#admin-avatar-upload-status"),
      backdrop: document.querySelector("#admin-backdrop"),
      genre: document.querySelector("#admin-genre"),
      country: document.querySelector("#admin-country"),
      interpreter: document.querySelector("#admin-interpreter"),
      videoUrl: document.querySelector("#admin-video-url"),
      videoUrl2: document.querySelector("#admin-video-url-2"),
      trailerUrl: document.querySelector("#admin-trailer-url"),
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
    let pendingPoster = null;
    let pendingAvatar = null;
    let posterConversion = 0;
    let avatarConversion = 0;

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

    function formatBytes(value) {
      const bytes = Number(value) || 0;
      if (bytes < 1024) return `${bytes} B`;
      if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
      return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }

    function setPosterStatus(message, isError) {
      if (!elements.posterStatus) return;
      elements.posterStatus.textContent = message || "";
      elements.posterStatus.classList.toggle("admin-status-error", Boolean(isError));
    }

    function setAvatarStatus(message, isError) {
      if (!elements.avatarStatus) return;
      elements.avatarStatus.textContent = message || "";
      elements.avatarStatus.classList.toggle("admin-status-error", Boolean(isError));
    }

    function resetPendingAvatar() {
      avatarConversion += 1;
      pendingAvatar = null;
      if (elements.avatarFile) elements.avatarFile.value = "";
      setAvatarStatus("", false);
    }

    function resetPendingPoster() {
      posterConversion += 1;
      pendingPoster = null;
      if (elements.posterFile) elements.posterFile.value = "";
      setPosterStatus("", false);
      resetPendingAvatar();
    }

    function loadImage(file) {
      return new Promise((resolve, reject) => {
        const objectUrl = URL.createObjectURL(file);
        const image = new Image();
        image.onload = () => {
          URL.revokeObjectURL(objectUrl);
          resolve(image);
        };
        image.onerror = () => {
          URL.revokeObjectURL(objectUrl);
          reject(new Error("The selected poster could not be read."));
        };
        image.src = objectUrl;
      });
    }

    function drawCropped(image, width, height) {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Poster conversion is not supported by this browser.");
      const targetRatio = width / height;
      const imageRatio = image.width / image.height;
      let sourceX = 0;
      let sourceY = 0;
      let sourceWidth = image.width;
      let sourceHeight = image.height;
      if (imageRatio > targetRatio) {
        sourceWidth = image.height * targetRatio;
        sourceX = (image.width - sourceWidth) / 2;
      } else {
        sourceHeight = image.width / targetRatio;
        sourceY = (image.height - sourceHeight) / 2;
      }
      context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, width, height);
      return canvas;
    }

    function canvasBlob(canvas, type, quality) {
      return new Promise((resolve) => {
        try {
          canvas.toBlob((blob) => resolve(blob && blob.type === type ? blob : null), type, quality);
        } catch (error) {
          resolve(null);
        }
      });
    }

    async function compressedCanvasBlob(canvas, type, quality) {
      const maxBytes = 65 * 1024;
      const qualities = [...new Set([quality, 0.65, 0.55, 0.45, 0.35, 0.25].filter((value) => value > 0 && value <= 1))];
      for (const value of qualities) {
        const blob = await canvasBlob(canvas, type, value);
        if (blob && blob.size > 0 && blob.size <= maxBytes) return blob;
      }
      throw new Error("The converted image could not be kept within the 65 KB target.");
    }

    function drawSocialCard(image) {
      const canvas = document.createElement("canvas");
      canvas.width = 1200;
      canvas.height = 630;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Social card conversion is not supported by this browser.");
      context.fillStyle = "#08090d";
      context.fillRect(0, 0, canvas.width, canvas.height);
      const background = drawCropped(image, 1200, 630);
      context.save();
      context.filter = "blur(18px) brightness(0.45)";
      context.globalAlpha = 0.65;
      context.drawImage(background, -24, -24, 1248, 678);
      context.restore();
      const poster = drawCropped(image, 400, 600);
      context.drawImage(poster, 400, 15, 400, 600);
      return canvas;
    }

    async function convertPoster(file) {
      const image = await loadImage(file);
      const quality = Number(config.POSTER_AVIF_QUALITY) || 0.78;
      const posterBlob = await compressedCanvasBlob(drawCropped(image, 600, 900), "image/avif", quality);
      const socialBlob = await compressedCanvasBlob(drawSocialCard(image), "image/jpeg", 0.78);
      return { file, posterBlob, posterType: "image/avif", posterExtension: "avif", socialBlob, socialType: "image/jpeg" };
    }

    async function convertAvatar(file) {
      const image = await loadImage(file);
      const quality = Number(config.POSTER_AVIF_QUALITY) || 0.78;
      const avatarBlob = await compressedCanvasBlob(drawCropped(image, 400, 400), "image/avif", quality);
      return { file, avatarBlob, avatarType: "image/avif", avatarExtension: "avif" };
    }

    async function handlePosterFile(event) {
      const file = event.target.files && event.target.files[0];
      const conversion = ++posterConversion;
      pendingPoster = null;
      if (!file) {
        setPosterStatus("", false);
        return;
      }
      if (file.type && !file.type.startsWith("image/")) {
        setPosterStatus("Choose an image file for the poster.", true);
        return;
      }
      setPosterStatus("Processing poster and social thumbnail...", false);
      try {
        const converted = await convertPoster(file);
        if (conversion !== posterConversion) return;
        pendingPoster = converted;
        setPosterStatus(`Original ${formatBytes(file.size)} → AVIF ${formatBytes(converted.posterBlob.size)} + social JPG ${formatBytes(converted.socialBlob.size)}`, false);
      } catch (error) {
        if (conversion !== posterConversion) return;
        setPosterStatus(error.message, true);
      }
    }

    async function handleAvatarFile(event) {
      const file = event.target.files && event.target.files[0];
      const conversion = ++avatarConversion;
      pendingAvatar = null;
      if (!file) {
        setAvatarStatus("", false);
        return;
      }
      if (file.type && !file.type.startsWith("image/")) {
        setAvatarStatus("Choose an image file for the dubber avatar.", true);
        return;
      }
      setAvatarStatus("Processing dubber avatar...", false);
      try {
        const converted = await convertAvatar(file);
        if (conversion !== avatarConversion) return;
        pendingAvatar = converted;
        setAvatarStatus(`Original ${formatBytes(file.size)} → AVIF ${formatBytes(converted.avatarBlob.size)}`, false);
      } catch (error) {
        if (conversion !== avatarConversion) return;
        setAvatarStatus(error.message, true);
      }
    }

    function storagePath(path) {
      return path.split("/").map((segment) => encodeURIComponent(segment)).join("/");
    }

    async function uploadStorageObject(path, blob) {
      const base = config.supabase.url.replace(/\/+$/, "");
      const bucket = encodeURIComponent(config.POSTER_BUCKET);
      const response = await window.fetch(`${base}/storage/v1/object/${bucket}/${storagePath(path)}`, {
        method: "POST",
        headers: {
          apikey: config.supabase.anonKey,
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": blob.type,
          "x-upsert": "true"
        },
        body: blob
      });
      await parseResponse(response);
    }

    function storageIdentity(fallback) {
      const identifier = window.crypto && typeof window.crypto.randomUUID === "function"
        ? window.crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const slug = String(elements.slug.value || elements.title.value || fallback)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || fallback;
      return { identifier, slug };
    }

    function requireStorageBucket() {
      const bucket = String(config.POSTER_BUCKET || "");
      if (!isConfigured() || !bucket || bucket.includes("YOUR_")) {
        throw new Error("Configure Supabase and POSTER_BUCKET before uploading images.");
      }
      return bucket;
    }

    async function uploadPendingPoster() {
      if (!pendingPoster) return;
      const bucket = requireStorageBucket();
      const { identifier, slug } = storageIdentity("poster");
      const type = currentEntity === "series" ? "series" : "movies";
      const basePath = `avif/${type}/${slug}-${identifier}`;
      const posterPath = `${basePath}.avif`;
      const socialPath = `${basePath}-og.jpg`;
      setStatus("Uploading poster and social card...", false);
      await uploadStorageObject(posterPath, pendingPoster.posterBlob);
      await uploadStorageObject(socialPath, pendingPoster.socialBlob);
      const base = config.supabase.url.replace(/\/+$/, "");
      const encodedBucket = encodeURIComponent(bucket);
      const publicUrl = `${base}/storage/v1/object/public/${encodedBucket}/${storagePath(posterPath)}`;
      elements.poster.value = publicUrl;
      setPosterStatus(`Uploaded ${formatBytes(pendingPoster.posterBlob.size)} AVIF and ${formatBytes(pendingPoster.socialBlob.size)} social card.`, false);
      pendingPoster = null;
    }

    async function uploadPendingAvatar() {
      if (!pendingAvatar) return;
      const bucket = requireStorageBucket();
      const { identifier, slug } = storageIdentity("dubber");
      const avatarPath = `avif/dubbers/${slug}-${identifier}.avif`;
      setStatus("Uploading dubber avatar...", false);
      await uploadStorageObject(avatarPath, pendingAvatar.avatarBlob);
      const base = config.supabase.url.replace(/\/+$/, "");
      const publicUrl = `${base}/storage/v1/object/public/${encodeURIComponent(bucket)}/${storagePath(avatarPath)}`;
      elements.avatar.value = publicUrl;
      setAvatarStatus(`Uploaded ${formatBytes(pendingAvatar.avatarBlob.size)} AVIF avatar.`, false);
      pendingAvatar = null;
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
      const isDubber = currentEntity === "dubbers";
      const movieOnly = [elements.year, elements.description, elements.poster, elements.posterFile, elements.backdrop, elements.genre, elements.country, elements.interpreter, elements.trailerUrl];
      const episodeOnly = [elements.seriesId, elements.season, elements.episode];
      const avatarOnly = [elements.avatar, elements.avatarFile];
      movieOnly.forEach((input) => {
        const field = input && input.closest(".field");
        if (field) field.hidden = isEpisode || isDubber;
      });
      episodeOnly.forEach((input) => {
        const field = input && input.closest(".field");
        if (field) field.hidden = !isEpisode;
      });
      avatarOnly.forEach((input) => {
        const field = input && input.closest(".field");
        if (field) field.hidden = !isDubber;
      });
      const slugField = elements.slug && elements.slug.closest(".field");
      if (slugField) slugField.hidden = isEpisode;
      const titleLabel = elements.title && elements.title.closest(".field") && elements.title.closest(".field").querySelector("label");
      if (titleLabel) titleLabel.textContent = isDubber ? "Dubber name" : "Title";
    }

    function recordLabel(record) {
      if (currentEntity === "episodes") {
        return `${record.title || "Episode"} · ${record.series_id || "series"} · S${record.season || 1}E${record.episode || 1}`;
      }
      if (currentEntity === "dubbers") return record.name || record.title || "Untitled";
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
      resetPendingPoster();
      elements.id.value = record ? record.id : "";
      elements.title.value = record ? (currentEntity === "dubbers" ? record.name || record.title || "" : record.title || "") : "";
      elements.slug.value = record && record.slug ? record.slug : "";
      elements.year.value = record && record.year ? record.year : "";
      elements.description.value = record && record.description ? record.description : "";
      elements.poster.value = record && record.poster ? record.poster : "";
      elements.avatar.value = record && (record.avatar_url || record.avatar) ? record.avatar_url || record.avatar : "";
      elements.backdrop.value = record && record.backdrop ? record.backdrop : "";
      elements.genre.value = record && Array.isArray(record.genre) ? record.genre.join(", ") : record && record.genre ? record.genre : "";
      elements.country.value = record && record.country ? record.country : "";
      elements.interpreter.value = record && record.interpreter ? record.interpreter : "";
      elements.videoUrl.value = record && record.video_url ? record.video_url : "";
      elements.videoUrl2.value = record && record.video_url_2 ? record.video_url_2 : "";
      elements.trailerUrl.value = record && (record.trailer_url || record.trailer || record.trailerUrl) ? record.trailer_url || record.trailer || record.trailerUrl : "";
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
      if (currentEntity === "dubbers") {
        return {
          name: elements.title.value.trim(),
          slug: elements.slug.value.trim(),
          avatar_url: elements.avatar.value.trim()
        };
      }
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
        video_url_2: elements.videoUrl2.value.trim(),
        trailer_url: elements.trailerUrl.value.trim()
      };
    }

    async function saveRecord(event) {
      event.preventDefault();
      if (!accessToken) return;
      const id = elements.id.value;
      setStatus("Saving record...", false);
      try {
        if (pendingAvatar && currentEntity === "dubbers") await uploadPendingAvatar();
        if (pendingPoster && currentEntity !== "episodes" && currentEntity !== "dubbers") await uploadPendingPoster();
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
    elements.posterFile.addEventListener("change", handlePosterFile);
    elements.avatarFile.addEventListener("change", handleAvatarFile);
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
