import type { StoryAct, ZoneTransitionDefinition } from "../core/story";

export const REPEAT_TRANSITION_AUTO_FADE_MS = 650;

export interface ZoneTransitionFactionBadge {
  readonly id: string;
  readonly name: string;
  readonly crest: string;
  readonly color: string;
}

export interface ZoneTransitionOverlayState {
  readonly transition: ZoneTransitionDefinition;
  readonly act: StoryAct | null;
  readonly isFirstVisit: boolean;
  readonly isActReveal: boolean;
  readonly controllingFaction?: ZoneTransitionFactionBadge | null;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function renderZoneTransitionOverlay(
  container: HTMLDivElement,
  state: ZoneTransitionOverlayState | null,
  onDismiss: () => void
): void {
  if (!state) {
    container.replaceChildren();
    container.hidden = true;
    return;
  }

  container.hidden = false;
  container.replaceChildren();

  const overlayClass = state.isFirstVisit
    ? "transition-overlay transition-overlay-first"
    : "transition-overlay transition-overlay-repeat";
  const overlay = el("div", overlayClass);
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", state.transition.title);

  if (!state.isFirstVisit) {
    overlay.onclick = onDismiss;
  }

  const card = el("div", "transition-card crpg-frame");
  card.appendChild(el("div", "title-crest", "◆  ◇  ◆"));

  if (state.act && (state.isActReveal || state.isFirstVisit)) {
    card.appendChild(
      el(
        "div",
        state.isActReveal
          ? "transition-act-badge transition-act-reveal"
          : "transition-act-badge",
        state.act.title
      )
    );
  }

  card.appendChild(el("h2", "transition-zone-title", state.transition.title));
  card.appendChild(el("div", "transition-subtitle", state.transition.subtitle));
  if (state.controllingFaction) {
    const fBadge = el("div", "transition-faction-badge");
    fBadge.style.borderColor = state.controllingFaction.color;
    fBadge.style.color = state.controllingFaction.color;
    const fDot = el("span", "transition-faction-dot");
    fDot.style.backgroundColor = state.controllingFaction.color;
    fBadge.append(
      fDot,
      el(
        "span",
        undefined,
        `${state.controllingFaction.crest} Controlled by ${state.controllingFaction.name}`
      )
    );
    card.appendChild(fBadge);
  }
  card.appendChild(el("div", "title-divider"));
  card.appendChild(el("p", "transition-blurb", state.transition.blurb));

  if (state.isFirstVisit) {
    const actions = el("div", "transition-actions");
    const continueBtn = el(
      "button",
      "crpg-btn title-primary-btn",
      "Continue"
    );
    continueBtn.type = "button";
    continueBtn.onclick = onDismiss;
    actions.appendChild(continueBtn);
    card.appendChild(actions);
    card.appendChild(
      el("div", "transition-hint", "Press Space or Enter to continue")
    );
  } else {
    card.appendChild(el("div", "transition-hint", "Click anywhere to skip"));
  }

  overlay.appendChild(card);
  container.appendChild(overlay);
}
