const SHARED_JOURNAL_PATH = "structureglobale/journal-bord.json";
const SHARED_JOURNAL_AUTHORS = [...VOLUNTEERS, "Bruno", "Maxime"];
const SHARED_JOURNAL_RETRY_DELAY = 15000;

class SharedJournalReadError extends Error {}

async function fetchSharedJournal(url, options) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const data = response.ok ? await response.json() : null;
    return { response, data };
  } finally {
    clearTimeout(timeout);
  }
}

function validateSharedJournal(data) {
  const validMessage = (message) => message &&
    typeof message.id === "string" && message.id.length > 0 &&
    typeof message.author === "string" && message.author.trim().length > 0 &&
    typeof message.text === "string" && message.text.trim().length > 0 &&
    typeof message.createdAt === "string" && !Number.isNaN(Date.parse(message.createdAt)) &&
    (message.updatedAt === undefined ||
      (typeof message.updatedAt === "string" && !Number.isNaN(Date.parse(message.updatedAt))));
  if (!Array.isArray(data) || !data.every((topic) =>
    validMessage(topic) && typeof topic.title === "string" && topic.title.trim().length > 0 &&
    Array.isArray(topic.replies) && topic.replies.every(validMessage)
  )) {
    throw new Error("Le format du journal de bord est invalide. Aucun changement n’a été enregistré.");
  }
  const ids = data.flatMap((topic) => [topic.id, ...topic.replies.map((reply) => reply.id)]);
  if (new Set(ids).size !== ids.length) {
    throw new Error("Le journal contient des identifiants en double. Aucun changement n’a été enregistré.");
  }
  return data;
}

async function readSharedJournal(token) {
  const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${SHARED_JOURNAL_PATH}`;
  const headers = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };
  let response, file;
  try {
    ({ response, data: file } = await fetchSharedJournal(url, { headers, cache: "no-store" }));
  } catch (error) {
    if (error.name !== "TypeError" && error.name !== "AbortError") throw error;
    throw new SharedJournalReadError("Connexion au journal GitHub impossible.", { cause: error });
  }
  if (response.status === 404) return { topics: [], sha: null };
  if (!response.ok) throw new SharedJournalReadError(`Impossible de charger le journal GitHub (${response.status}).`);
  if (!file || typeof file.sha !== "string" || typeof file.content !== "string") {
    throw new Error("Le contenu du journal reçu de GitHub est invalide.");
  }
  return {
    topics: validateSharedJournal(JSON.parse(base64ToUtf8(file.content.replace(/\n/g, "")))),
    sha: file.sha
  };
}

async function readPublishedJournal() {
  const url = new URL("journal-bord.json", document.baseURI);
  url.searchParams.set("actualisation", Date.now().toString());
  const { response, data } = await fetchSharedJournal(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`Impossible de charger le journal publié (${response.status}).`);
  return validateSharedJournal(data);
}

async function writeSharedJournal(token, topics, sha) {
  const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${SHARED_JOURNAL_PATH}`;
  const response = await fetch(url, {
    method: "PUT",
    headers: {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      message: "Mettre à jour le journal de bord",
      content: utf8ToBase64(JSON.stringify(topics, null, 2) + "\n"),
      ...(sha ? { sha } : {})
    })
  });
  if (response.status === 409 || response.status === 422) {
    throw new Error("Le journal a changé ou n’a pas pu être enregistré. Actualisez-le et réessayez.");
  }
  if (!response.ok) throw new Error(`Impossible d’enregistrer le journal sur GitHub (${response.status}).`);
}

function renderSharedJournal(container) {
  const section = document.createElement("section");
  section.className = "content-card";
  const heading = document.createElement("h2");
  heading.textContent = "Sujets et réponses";
  const notice = document.createElement("p");
  notice.textContent = "Ce journal est public. Ne publiez pas d’informations confidentielles ou personnelles. Un jeton GitHub personnel est nécessaire pour écrire ; il donne accès à la modification du dépôt.";

  const tokenLabel = document.createElement("label");
  tokenLabel.textContent = "Jeton GitHub (nécessaire pour enregistrer)";
  const tokenInput = document.createElement("input");
  tokenInput.type = "password";
  tokenInput.autocomplete = "off";
  tokenInput.placeholder = sessionStorage.getItem(TOKEN_STORAGE_KEY)
    ? "Laisser vide pour réutiliser le jeton de cette session"
    : "Jeton personnel autorisé à écrire dans USGdodo";
  tokenLabel.append(tokenInput);
  const tokenArea = document.createElement("div");
  tokenArea.className = "journal-form";
  tokenArea.append(tokenLabel);

  const status = document.createElement("p");
  status.className = "journal-status";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const actions = document.createElement("div");
  actions.className = "journal-actions";
  const newButton = document.createElement("button");
  newButton.type = "button";
  newButton.textContent = "Nouveau sujet";
  newButton.disabled = true;
  const refreshButton = document.createElement("button");
  refreshButton.type = "button";
  refreshButton.textContent = "Actualiser le journal";
  actions.append(newButton, refreshButton);
  const composer = document.createElement("div");
  const list = document.createElement("div");
  section.append(heading, notice, tokenArea, actions, status, composer, list);
  container.append(section);

  let topics = [];
  let busy = false;
  let retryTimer = null;

  function setStatus(message, type = "") {
    status.className = `journal-status${type ? ` ${type}` : ""}`;
    status.textContent = message;
  }

  function getToken() {
    const entered = tokenInput.value.trim();
    if (entered) {
      sessionStorage.setItem(TOKEN_STORAGE_KEY, entered);
      tokenInput.value = "";
      tokenInput.placeholder = "Laisser vide pour réutiliser le jeton de cette session";
    }
    return sessionStorage.getItem(TOKEN_STORAGE_KEY) || "";
  }

  function formatDate(value) {
    return new Intl.DateTimeFormat("fr-FR", {
      dateStyle: "long", timeStyle: "short", timeZone: "Europe/Paris"
    }).format(new Date(value));
  }

  function createButton(label, handler) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.addEventListener("click", handler);
    return button;
  }

  function isSameMessage(current, original) {
    return current && current.id === original.id && current.author === original.author &&
      current.text === original.text && current.createdAt === original.createdAt &&
      current.updatedAt === original.updatedAt;
  }

  async function deleteMessage(topicId, original, isTopic) {
    if (busy || activeProfile !== "president") return;
    const description = isTopic ? "ce sujet et toutes ses réponses" : "cette réponse";
    if (!window.confirm(`Supprimer ${description} définitivement ?`)) return;

    const token = getToken();
    if (!token) {
      setStatus("Renseignez votre jeton GitHub pour enregistrer.", "error");
      tokenInput.focus();
      return;
    }

    busy = true;
    newButton.disabled = true;
    refreshButton.disabled = true;
    setStatus("Suppression dans GitHub…");
    try {
      const latest = await readSharedJournal(token);
      const topicIndex = latest.topics.findIndex((topic) => topic.id === topicId);
      if (topicIndex === -1) throw new Error("Ce sujet n’existe plus. Actualisez le journal.");
      const topic = latest.topics[topicIndex];

      if (isTopic) {
        const repliesUnchanged = topic.replies.length === original.replies.length &&
          topic.replies.every((reply, index) => isSameMessage(reply, original.replies[index]));
        if (!isSameMessage(topic, original) || topic.title !== original.title || !repliesUnchanged) {
          throw new Error("Ce sujet a changé depuis son affichage. Actualisez le journal avant de le supprimer.");
        }
        latest.topics.splice(topicIndex, 1);
      } else {
        const replyIndex = topic.replies.findIndex((reply) => reply.id === original.id);
        if (replyIndex === -1) throw new Error("Cette réponse n’existe plus. Actualisez le journal.");
        if (!isSameMessage(topic.replies[replyIndex], original)) {
          throw new Error("Cette réponse a changé depuis son affichage. Actualisez le journal avant de la supprimer.");
        }
        topic.replies.splice(replyIndex, 1);
      }

      await writeSharedJournal(token, latest.topics, latest.sha);
      topics = latest.topics;
      renderTopics();
      setStatus("Élément supprimé du journal.", "success");
    } catch (error) {
      setStatus(error.message, "error");
    } finally {
      busy = false;
      newButton.disabled = false;
      refreshButton.disabled = false;
    }
  }

  function renderMessage(message, parent, topicId, isTopic) {
    const metadata = document.createElement("p");
    metadata.className = "journal-meta";
    metadata.textContent = `${message.author} — ${formatDate(message.createdAt)}${message.updatedAt ? ` (modifié le ${formatDate(message.updatedAt)})` : ""}`;
    const text = document.createElement("p");
    text.className = "journal-message";
    text.textContent = message.text;
    parent.append(metadata, text);
    const buttons = document.createElement("div");
    buttons.className = "journal-actions";
    if (isTopic) {
      buttons.append(createButton("Répondre", () => showForm("reply", topicId)));
    }
    if (activeProfile === "president") {
      buttons.append(createButton("Modifier", () => showForm("edit", topicId, message)));
      buttons.append(createButton("Supprimer", () => deleteMessage(topicId, message, isTopic)));
    }
    parent.append(buttons);
  }

  function renderTopics() {
    list.replaceChildren();
    if (!topics.length) {
      const empty = document.createElement("p");
      empty.textContent = "Aucun sujet pour le moment.";
      list.append(empty);
      return;
    }
    [...topics].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).forEach((topic) => {
      const article = document.createElement("article");
      article.className = "journal-topic";
      const title = document.createElement("h3");
      title.textContent = topic.title;
      article.append(title);
      renderMessage(topic, article, topic.id, true);
      topic.replies.forEach((reply) => {
        const replyElement = document.createElement("div");
        replyElement.className = "journal-reply";
        renderMessage(reply, replyElement, topic.id, false);
        article.append(replyElement);
      });
      list.append(article);
    });
  }

  async function refresh() {
    if (busy) {
      scheduleRetry();
      return;
    }
    clearTimeout(retryTimer);
    retryTimer = null;
    busy = true;
    newButton.disabled = true;
    refreshButton.disabled = true;
    setStatus("Chargement du journal…");
    try {
      try {
        const result = await readSharedJournal(getToken());
        topics = result.topics;
        setStatus("");
      } catch (error) {
        if (!(error instanceof SharedJournalReadError)) throw error;
        console.warn("Lecture GitHub du journal impossible ; utilisation de la version publiée.", error);
        topics = await readPublishedJournal();
        setStatus("Version publiée affichée : elle peut avoir quelques minutes de retard. Nouvelle tentative automatique…");
        scheduleRetry();
      }
      renderTopics();
      newButton.disabled = false;
    } catch (error) {
      console.error("Chargement du journal impossible.", error);
      const detail = error instanceof TypeError ? "" : ` ${error.message}`;
      setStatus(`Impossible de charger le journal.${detail} Nouvelle tentative automatique…`, "error");
      scheduleRetry();
    } finally {
      busy = false;
      refreshButton.disabled = false;
    }
  }

  function scheduleRetry() {
    if (retryTimer !== null) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (section.isConnected) refresh();
    }, SHARED_JOURNAL_RETRY_DELAY);
  }

  function showForm(mode, topicId = null, original = null) {
    if (busy || (mode === "edit" && activeProfile !== "president")) return;
    const form = document.createElement("form");
    form.className = "journal-form";
    const title = document.createElement("h3");
    title.textContent = mode === "new" ? "Nouveau sujet" : mode === "reply" ? "Répondre au sujet" : "Modifier le message";
    form.append(title);

    let subjectInput = null;
    if (mode === "new" || (mode === "edit" && original.id === topicId)) {
      const label = document.createElement("label");
      label.textContent = "Sujet";
      subjectInput = document.createElement("input");
      subjectInput.required = true;
      subjectInput.maxLength = 120;
      subjectInput.value = original ? original.title : "";
      label.append(subjectInput);
      form.append(label);
    }

    let authorInput = null;
    if (mode !== "edit") {
      const label = document.createElement("label");
      label.textContent = "Rédacteur";
      authorInput = document.createElement("select");
      authorInput.required = true;
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = "Choisissez un rédacteur";
      authorInput.append(placeholder);
      SHARED_JOURNAL_AUTHORS.forEach((name) => {
        const option = document.createElement("option");
        option.value = name;
        option.textContent = name;
        authorInput.append(option);
      });
      label.append(authorInput);
      form.append(label);
    }

    const textLabel = document.createElement("label");
    textLabel.textContent = "Message";
    const textInput = document.createElement("textarea");
    textInput.required = true;
    textInput.maxLength = 5000;
    textInput.value = original ? original.text : "";
    textLabel.append(textInput);
    const buttons = document.createElement("div");
    buttons.className = "journal-actions";
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.textContent = "Valider";
    const cancel = createButton("Annuler", () => composer.replaceChildren());
    buttons.append(submit, cancel);
    form.append(textLabel, buttons);
    composer.replaceChildren(form);
    (subjectInput || authorInput || textInput).focus();

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (busy || (mode === "edit" && activeProfile !== "president")) return;
      const text = textInput.value.trim();
      const subject = subjectInput ? subjectInput.value.trim() : "";
      if (!text || (subjectInput && !subject)) {
        setStatus("Renseignez le sujet et le message.", "error");
        return;
      }
      const token = getToken();
      if (!token) {
        setStatus("Renseignez votre jeton GitHub pour enregistrer.", "error");
        tokenInput.focus();
        return;
      }
      busy = true;
      submit.disabled = true;
      cancel.disabled = true;
      newButton.disabled = true;
      refreshButton.disabled = true;
      setStatus("Enregistrement dans GitHub…");
      try {
        const latest = await readSharedJournal(token);
        const now = new Date().toISOString();
        if (mode === "new") {
          latest.topics.push({
            id: crypto.randomUUID(), title: subject, author: authorInput.value,
            text, createdAt: now, replies: []
          });
        } else {
          const topic = latest.topics.find((item) => item.id === topicId);
          if (!topic) throw new Error("Ce sujet n’existe plus. Actualisez le journal.");
          if (mode === "reply") {
            topic.replies.push({ id: crypto.randomUUID(), author: authorInput.value, text, createdAt: now });
          } else {
            const message = original.id === topicId ? topic : topic.replies.find((item) => item.id === original.id);
            if (!message) throw new Error("Ce message n’existe plus. Actualisez le journal.");
            if (message.text !== original.text || message.updatedAt !== original.updatedAt ||
                (subjectInput && message.title !== original.title)) {
              throw new Error("Ce message a changé depuis son affichage. Actualisez le journal avant de le modifier.");
            }
            message.text = text;
            if (subjectInput) message.title = subject;
            message.updatedAt = now;
          }
        }
        await writeSharedJournal(token, latest.topics, latest.sha);
        topics = latest.topics;
        composer.replaceChildren();
        renderTopics();
        setStatus("Message enregistré dans GitHub.", "success");
      } catch (error) {
        setStatus(error.message, "error");
      } finally {
        busy = false;
        submit.disabled = false;
        cancel.disabled = false;
        newButton.disabled = false;
        refreshButton.disabled = false;
      }
    });
  }

  newButton.addEventListener("click", () => showForm("new"));
  refreshButton.addEventListener("click", refresh);
  refresh();
}
