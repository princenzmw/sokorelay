/**
 * Boots the Mzigo Price Oracle assistant inside the page.
 */
export class AssistantMount {
  static GREETING = "I can benchmark Maize, Beans, and Goat prices across 233 Kenyan markets, audit supplier quotes for price gouging, and list high-inflation counties.";
  static DIALOGS = {};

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
      const needsKey = AssistantMount.needsKey(booted.engine);
      status.textContent = needsKey
        ? "Zero-key benchmark workbench is live above. Add an AI provider key in AI model settings below to run the chat agent."
        : "Assistant connected to the 233-market Kenyan RTFP oracle.";
      if (!needsKey) {
        AssistantMount.greet();
      }
      return booted.engine;
    } catch (error) {
      status.textContent = "The assistant could not load. You can still use the benchmark workbench above.";
      console.error("Assistant startup failed", error);
      return null;
    }
  }

  static needsKey(engine) {
    return !engine.mockLLM
      && !engine.publisherFundedLLM
      && (!engine.byokKey || engine.byokKey === "demo");
  }

  static greet() {
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (first) {
      first.textContent = AssistantMount.GREETING;
    }
  }

  static async review(items) {
    const confirmed = await AssistantMount.defaultReview(items);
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
}

if (typeof window !== "undefined") {
  await AssistantMount.start();
}
