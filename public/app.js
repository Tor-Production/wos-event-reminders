import { localizeDashboard, translateApiError } from "./i18n.js?v=9b527d4dd16c";
import { createReminderDialogState } from "./reminder-copy.js?v=20408df6c342";

const t = localizeDashboard(document);
const $ = (selector) => document.querySelector(selector);
const state = { events: [], archivedEvents: [], deliveries: [] };
const REMINDERS_API_PATH = "/api/reminders";
const ARCHIVE_API_PATH = "/api/archive";
const REMINDER_PREVIEW_API_PATH = "/api/reminder-preview";
const REMINDER_TEST_API_PATH = "/api/reminder-test";

const loginView = $("#login-view");
const appView = $("#app-view");
const dialog = $("#event-dialog");

document.addEventListener("DOMContentLoaded", initialize);
$("#login-form").addEventListener("submit", onLogin);
$("#logout-button").addEventListener("click", onLogout);
$("#test-button").addEventListener("click", onSendTest);
$("#refresh-button").addEventListener("click", loadDashboard);
$("#add-button").addEventListener("click", () => openEventDialog());
$("#archive-view-button").addEventListener("click", showArchive);
$("#schedule-view-button").addEventListener("click", showSchedule);
$("#event-form").addEventListener("submit", saveEvent);
$("#schedule-type").addEventListener("change", () => {
  updateScheduleTypeControls();
  queueReminderPreview();
});
$("#event-test-button").addEventListener("click", onSendReminderTest);
for (const selector of [
  "#event-name", "#anchor-date", "#start-time", "#interval-days",
  "#reminder-minutes", "#event-message",
]) {
  $(selector).addEventListener("input", queueReminderPreview);
}
$("#event-enabled").addEventListener("change", queueReminderPreview);
$("#close-dialog").addEventListener("click", () => dialog.close());
$("#cancel-dialog").addEventListener("click", () => dialog.close());

async function initialize() {
  try {
    await api("/api/session");
    showDashboard();
    await loadDashboard();
  } catch {
    showLogin();
  }
}

async function onLogin(event) {
  event.preventDefault();
  const button = event.submitter;
  const error = $("#login-error");
  error.textContent = "";
  button.disabled = true;
  try {
    await api("/api/login", {
      method: "POST",
      body: { password: $("#password").value },
    });
    $("#password").value = "";
    showDashboard();
    await loadDashboard();
  } catch (failure) {
    error.textContent = failure.message;
  } finally {
    button.disabled = false;
  }
}

async function onLogout() {
  await api("/api/logout", { method: "POST" }).catch(() => {});
  showLogin();
}

async function onSendTest() {
  const button = $("#test-button");
  button.disabled = true;
  try {
    await api("/api/send-test", { method: "POST" });
    toast(t("toast.test"));
  } catch (error) {
    toast(error.message);
  } finally {
    button.disabled = false;
  }
}

async function loadDashboard() {
  const dashboardError = $("#dashboard-error");
  dashboardError.textContent = "";
  dashboardError.classList.add("hidden");

  try {
    const [eventsResult, archiveResult, deliveriesResult] = await Promise.all([
      api(REMINDERS_API_PATH),
      api(ARCHIVE_API_PATH),
      api("/api/deliveries"),
    ]);
    state.events = eventsResult.events;
    state.archivedEvents = archiveResult.events;
    state.deliveries = deliveriesResult.deliveries;
    renderEvents();
    renderArchive();
    renderDeliveries();
    renderSummary();
  } catch (error) {
    if (error.status === 401) showLogin();
    else {
      const message = t("error.dashboard", { detail: error.message });
      dashboardError.textContent = message;
      dashboardError.classList.remove("hidden");
      toast(message);
    }
  }
}

function scheduleTypeLabel(type) {
  return type === "one_time" ? t("schedule.oneTime") : t("schedule.recurring");
}

function intervalLabel(days) {
  return days === 1 ? t("schedule.daily") : t("schedule.interval", { days });
}

function renderEvents() {
  const list = $("#events-list");
  list.replaceChildren();
  $("#events-empty").classList.toggle("hidden", state.events.length > 0);

  for (const event of state.events) {
    const card = element("article", "event-card");
    const identity = element("div");
    const name = element("div", "event-name");
    name.append(element("span", `status-dot${event.enabled ? "" : " off"}`));
    name.append(document.createTextNode(event.name));
    name.append(element(
      "span",
      `schedule-badge ${event.schedule_type}`,
      scheduleTypeLabel(event.schedule_type),
    ));
    identity.append(name);
    const scheduleSummary = event.schedule_type === "one_time"
      ? oneTimeStatus(event)
      : event.enabled ? intervalLabel(event.interval_days) : t("schedule.disabled");
    identity.append(element("div", "event-meta", scheduleSummary));

    const time = element("div", "event-time");
    time.append(element("strong", "", formatUtc(event.next_start_at)));
    time.append(element(
      "div",
      "event-meta",
      event.schedule_type === "one_time"
        ? t("schedule.exactReminder", { minutes: event.reminder_minutes })
        : t("schedule.reminder", { minutes: event.reminder_minutes }),
    ));

    const message = element("div", "event-meta", event.message);
    const actions = element("div", "event-actions");
    const edit = element("button", "ghost", t("schedule.edit"));
    edit.type = "button";
    edit.addEventListener("click", () => openEventDialog(event));
    const copy = element("button", "ghost", t("schedule.copy"));
    copy.type = "button";
    copy.addEventListener("click", () => openEventDialog(event, "copy"));
    const archive = element("button", "danger", t("schedule.archive"));
    archive.type = "button";
    archive.addEventListener("click", () => archiveEvent(event));
    actions.append(edit, copy, archive);
    card.append(identity, time, message, actions);
    list.append(card);
  }
}

function renderArchive() {
  const list = $("#archive-list");
  list.replaceChildren();
  $("#archive-empty").classList.toggle("hidden", state.archivedEvents.length > 0);
  $("#archive-view-button").textContent = t("archive.count", { count: state.archivedEvents.length });

  for (const event of state.archivedEvents) {
    const card = element("article", "event-card archived");
    const identity = element("div");
    const name = element("div", "event-name");
    name.append(element("span", "status-dot off"));
    name.append(document.createTextNode(event.name));
    name.append(element(
      "span",
      `schedule-badge ${event.schedule_type}`,
      scheduleTypeLabel(event.schedule_type),
    ));
    identity.append(name);
    identity.append(element(
      "div",
      "event-meta",
      t(event.archived_reason === "expired" ? "archive.expiredAt" : "archive.archivedAt", {
        time: formatUtc(event.archived_at),
      }),
    ));

    const time = element("div", "event-time");
    time.append(element("strong", "", formatUtc(event.next_start_at)));
    time.append(element(
      "div",
      "event-meta",
      event.schedule_type === "one_time"
        ? t("archive.exact")
        : intervalLabel(event.interval_days),
    ));

    const message = element("div", "event-meta", event.message);
    const actions = element("div", "event-actions");
    const restore = element("button", "ghost", t("archive.restore"));
    restore.type = "button";
    restore.addEventListener("click", () => openEventDialog(event, "restore"));
    const remove = element("button", "danger", t("archive.delete"));
    remove.type = "button";
    remove.addEventListener("click", () => permanentlyDeleteEvent(event));
    actions.append(restore, remove);
    card.append(identity, time, message, actions);
    list.append(card);
  }
}

function deliveryStatusLabel(status) {
  switch (status) {
    case "pending": return t("history.pending");
    case "sent": return t("history.sent");
    case "failed": return t("history.failed");
    case "skipped": return t("history.skipped");
    default: return status;
  }
}

function renderDeliveries() {
  const body = $("#deliveries-body");
  body.replaceChildren();
  $("#deliveries-empty").classList.toggle("hidden", state.deliveries.length > 0);
  $(".table-wrap").classList.toggle("hidden", state.deliveries.length === 0);

  for (const delivery of state.deliveries) {
    const row = document.createElement("tr");
    const eventCell = element("td", "", delivery.event_name);
    const typeCell = document.createElement("td");
    const typeLabel = scheduleTypeLabel(delivery.schedule_type);
    const typeBadge = element(
      "span",
      `schedule-badge ${delivery.schedule_type}`,
      typeLabel,
    );
    typeBadge.setAttribute("aria-label", t("history.typeLabel", { type: typeLabel }));
    typeCell.append(typeBadge);
    const scheduledCell = element("td", "", formatUtc(delivery.scheduled_for));
    const statusCell = document.createElement("td");
    statusCell.append(element("span", `badge ${delivery.status}`, deliveryStatusLabel(delivery.status)));
    const attemptedCell = element("td", "", formatUtc(delivery.attempted_at));
    if (delivery.error) attemptedCell.title = translateApiError(delivery.error, t);
    row.append(eventCell, typeCell, scheduledCell, statusCell, attemptedCell);
    body.append(row);
  }
}

function renderSummary() {
  const active = state.events.filter((event) => event.enabled);
  $("#active-count").textContent = String(active.length);
  $("#next-reminder").textContent = active.length
    ? formatUtc(active.sort((a, b) => Date.parse(a.next_reminder_at) - Date.parse(b.next_reminder_at))[0].next_reminder_at)
    : t("summary.noneScheduled");
  const sent = state.deliveries.find((delivery) => delivery.status === "sent");
  $("#last-delivery").textContent = sent
    ? t("summary.lastSent", { name: sent.event_name, time: formatUtc(sent.sent_at) })
    : t("summary.noDeliveries");
}

function openEventDialog(event = null, action = "save") {
  const dialogState = createReminderDialogState(event, action, Date.now(), t);
  $("#dialog-title").textContent = dialogState.title;
  $("#event-id").value = dialogState.id;
  $("#event-action").value = dialogState.action;
  $("#event-name").value = dialogState.values.name;
  $("#schedule-type").value = dialogState.values.schedule_type;
  $("#anchor-date").value = dialogState.values.anchor_date;
  $("#start-time").value = dialogState.values.start_time_utc;
  $("#interval-days").value = dialogState.values.interval_days;
  $("#reminder-minutes").value = dialogState.values.reminder_minutes;
  $("#event-message").value = dialogState.values.message;
  $("#event-enabled").checked = dialogState.values.enabled;
  $("#save-event-button").textContent = dialogState.saveLabel;
  const guidance = $("#restore-guidance");
  guidance.textContent = dialogState.guidance;
  guidance.classList.toggle("hidden", !dialogState.guidance);
  $("#form-error").textContent = "";
  updateScheduleTypeControls();
  dialog.showModal();
  queueReminderPreview({ immediate: true });
  $("#event-name").focus();
}

async function saveEvent(event) {
  event.preventDefault();
  const button = event.submitter;
  const id = $("#event-id").value;
  const restoring = $("#event-action").value === "restore";
  const copying = $("#event-action").value === "copy";
  const payload = readEventFormPayload();

  button.disabled = true;
  $("#form-error").textContent = "";
  try {
    const path = restoring
      ? `${ARCHIVE_API_PATH}/${id}`
      : id ? `${REMINDERS_API_PATH}/${id}` : REMINDERS_API_PATH;
    await api(path, {
      method: restoring || id ? "PUT" : "POST",
      body: payload,
    });
    dialog.close();
    toast(restoring
      ? t("toast.restored")
      : copying ? t("toast.copied") : id ? t("toast.updated") : t("toast.added"));
    await loadDashboard();
  } catch (error) {
    $("#form-error").textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

function readEventFormPayload() {
  return {
    name: $("#event-name").value,
    schedule_type: $("#schedule-type").value,
    anchor_date: $("#anchor-date").value,
    start_time_utc: $("#start-time").value,
    interval_days: Number($("#interval-days").value),
    reminder_minutes: Number($("#reminder-minutes").value),
    message: $("#event-message").value,
    enabled: $("#event-enabled").checked,
  };
}

let previewTimer;
let previewRequestId = 0;

function queueReminderPreview({ immediate = false } = {}) {
  clearTimeout(previewTimer);
  const requestId = ++previewRequestId;
  const preview = $("#reminder-preview-content");
  const sendButton = $("#event-test-button");
  preview.textContent = t("preview.updating");
  preview.classList.add("preview-placeholder");
  sendButton.disabled = true;
  previewTimer = setTimeout(
    () => updateReminderPreview(requestId),
    immediate ? 0 : 180,
  );
}

async function updateReminderPreview(requestId) {
  const preview = $("#reminder-preview-content");
  const sendButton = $("#event-test-button");
  try {
    const result = await api(REMINDER_PREVIEW_API_PATH, {
      method: "POST",
      body: readEventFormPayload(),
    });
    if (requestId !== previewRequestId) return;
    preview.textContent = result.message;
    preview.classList.remove("preview-placeholder");
    sendButton.disabled = false;
  } catch {
    if (requestId !== previewRequestId) return;
    preview.textContent = t("preview.incomplete");
    preview.classList.add("preview-placeholder");
    sendButton.disabled = true;
  }
}

async function onSendReminderTest() {
  const button = $("#event-test-button");
  button.disabled = true;
  $("#form-error").textContent = "";
  try {
    await api(REMINDER_TEST_API_PATH, {
      method: "POST",
      body: readEventFormPayload(),
    });
    toast(t("toast.testReminder"));
  } catch (error) {
    $("#form-error").textContent = error.message;
  } finally {
    queueReminderPreview({ immediate: true });
  }
}

function updateScheduleTypeControls() {
  const oneTime = $("#schedule-type").value === "one_time";
  $("#interval-field").classList.toggle("hidden", oneTime);
  $("#interval-days").disabled = oneTime;
  $("#interval-days").required = !oneTime;
  $("#date-label-text").textContent = oneTime
    ? t("dialog.date")
    : t("dialog.firstDate");
}

function oneTimeStatus(event) {
  if (event.terminal_status === "completed") return t("schedule.completed");
  if (event.terminal_status === "failed") return t("schedule.failed");
  return event.enabled ? t("schedule.once") : t("schedule.disabled");
}

async function archiveEvent(event) {
  if (!confirm(t("archive.confirm", { name: event.name }))) return;
  try {
    await api(`${REMINDERS_API_PATH}/${event.id}`, { method: "DELETE" });
    toast(t("toast.archived"));
    await loadDashboard();
  } catch (error) {
    toast(error.message);
  }
}

async function permanentlyDeleteEvent(event) {
  if (!confirm(t("archive.confirmDelete", { name: event.name }))) return;
  try {
    await api(`${ARCHIVE_API_PATH}/${event.id}`, { method: "DELETE" });
    toast(t("toast.deleted"));
    await loadDashboard();
  } catch (error) {
    toast(error.message);
  }
}

function showArchive() {
  $("#schedule-panel").classList.add("hidden");
  $("#archive-panel").classList.remove("hidden");
}

function showSchedule() {
  $("#archive-panel").classList.add("hidden");
  $("#schedule-panel").classList.remove("hidden");
}

async function api(path, options = {}) {
  let response;
  try {
    response = await fetch(path, {
      method: options.method || "GET",
      credentials: "same-origin",
      headers: options.body ? { "Content-Type": "application/json" } : undefined,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
  } catch (cause) {
    throw new Error(t("error.unreachable", {
      path, detail: cause?.message || t("error.network"),
    }), { cause });
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error
      ? translateApiError(data.error, t)
      : t("error.request", { status: response.status }));
    error.status = response.status;
    throw error;
  }
  return data;
}

function showDashboard() {
  loginView.classList.add("hidden");
  appView.classList.remove("hidden");
}

function showLogin() {
  appView.classList.add("hidden");
  loginView.classList.remove("hidden");
  $("#password").focus();
}

function formatUtc(value) {
  if (!value) return t("common.empty");
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(value)) + " UTC";
}

function element(tag, className = "", text = "") {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

let toastTimer;
function toast(message) {
  const node = $("#toast");
  node.textContent = message;
  node.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.add("hidden"), 3500);
}
