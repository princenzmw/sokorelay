import { App } from "./script.js";

export class AssistantMount {
  static GREETING = "I can quote Rift Valley maize, beans, and goat lots in Eldoret and place a version-locked reservation for you.";

  static DIALOGS = {
    reserve_lot: {
      title: "Reserve wholesale lot?",
      sentence: "This holds inventory at Rift Valley Grain Co-op and increments the lot version.",
      confirm: "Reserve lot",
      decline: "Keep browsing",
    },
  };

  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    try {
      const { boot } = await import("./runtime/index.js");
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AssistantMount.engine = booted.engine;
      AssistantMount.defaultReview = booted.engine.onActionConfirm;
      booted.engine.onActionConfirm = AssistantMount.review;
      AssistantMount.defaultConsent = booted.engine.onConsent;
      booted.engine.onConsent = AssistantMount.consent;
      const needsKey = !booted.engine.mockLLM && !booted.engine.publisherFundedLLM && (!booted.engine.byokKey || booted.engine.byokKey === "demo");
      status.textContent = needsKey
        ? "Zero-key catalog and reservation form are live above. Add a key in AI model settings below to run the chat assistant."
        : "Assistant connected to Rift Valley Grain Co-op.";
      if (!needsKey) {
        const first = document.querySelector("#ns-msgs .ns-msg.bot");
        if (first) first.textContent = AssistantMount.GREETING;
      }
      return booted.engine;
    } catch (error) {
      status.textContent = "The assistant could not load. You can still use the reservation form above.";
      console.error("Assistant startup failed", error);
      return null;
    }
  }

  static async review(items) {
    let confirmed = false;
    const pageOrigin = new URL(document.URL).origin;
    const own = items.length === 1 && items[0].origin === pageOrigin;
    if (own && Object.hasOwn(AssistantMount.DIALOGS, items[0].action)) {
      const content = AssistantMount.dialogContent(items[0]);
      if (content.refusal) throw new Error(content.refusal);
      confirmed = await new Promise((resolve) => AssistantMount.openDialog(content, resolve));
    } else {
      confirmed = await AssistantMount.defaultReview(items);
    }
    if (document.activeElement === document.body || document.activeElement === null) {
      document.querySelector("#ns-input")?.focus();
    }
    return confirmed;
  }

  static async consent(info) {
    const answer = await AssistantMount.defaultConsent(info);
    if (document.activeElement === document.body || document.activeElement === null) {
      document.querySelector("#ns-input")?.focus();
    }
    return answer;
  }

  static dialogContent(item) {
    const check = App.page.checkReserve(item.arguments);
    if (!check.ok) {
      return { ...AssistantMount.DIALOGS[item.action], refusal: check.reason, details: {}, exact: "" };
    }
    return {
      ...AssistantMount.DIALOGS[item.action],
      details: {
        Destination: "Rift Valley Grain & Livestock Co-op",
        Lot: `${check.title} (${item.arguments.lotId})`,
        Packs: item.arguments.packs,
        "Quoted Pack Price": `${item.arguments.quotedPackPriceKes} KES`,
        Total: check.totalKes,
        Version: check.version,
      },
      exact: `${item.action} on ${item.origin} (${item.effect})\n${JSON.stringify(item.arguments, null, 2)}`,
    };
  }

  static openDialog(content, resolve) {
    const dialog = document.createElement("dialog");
    dialog.className = "assistant-review";
    const heading = document.createElement("h2");
    heading.textContent = content.title;
    heading.tabIndex = -1;
    const sentence = document.createElement("p");
    sentence.textContent = content.sentence;
    const list = document.createElement("dl");
    for (const [k, v] of Object.entries(content.details)) {
      const dt = document.createElement("dt");
      dt.textContent = k;
      const dd = document.createElement("dd");
      dd.textContent = String(v);
      list.append(dt, dd);
    }
    const exact = document.createElement("details");
    const sum = document.createElement("summary");
    sum.textContent = "Technical details";
    const pre = document.createElement("pre");
    pre.textContent = content.exact;
    exact.append(sum, pre);
    const confirmBtn = document.createElement("button");
    confirmBtn.textContent = content.confirm;
    confirmBtn.addEventListener("click", () => dialog.close("confirm"));
    const declineBtn = document.createElement("button");
    declineBtn.className = "assistant-decline";
    declineBtn.textContent = content.decline;
    declineBtn.addEventListener("click", () => dialog.close("decline"));
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(dialog.returnValue === "confirm");
    });
    dialog.append(heading, sentence, list, exact, confirmBtn, declineBtn);
    document.body.append(dialog);
    dialog.showModal();
  }
}

if (typeof window !== "undefined") {
  await AssistantMount.start();
}
