import {
  GUILE_CHECK_BONUS_PER_POINT,
  MAX_CHARACTER_NAME_LENGTH,
  POWER_DAMAGE_PER_POINT,
  SOUL_BREATH_PER_POINT,
  STARTING_ATTRIBUTE_POINTS,
  STARTING_SKILL_COUNT,
  VITALITY_HP_PER_POINT,
  computeCharacterStats,
  getSortedPlayableClasses,
  sanitizeCharacterName,
  type AttributeAllocation,
  type AttributeKey,
  type CharacterCreationConfig,
  type ClassCatalog,
  type PlayableClassDefinition,
} from "../core/classes";
import {
  formatDiceAsRange,
  formatRangeLabel,
  getSortedPlayerSkills,
  type SkillCatalog,
  type SkillDefinition,
} from "../core/skills";
import type { ResolvedPrologueSlide } from "../core/story";
import { getAssetPath, getSkillIconKey } from "../render/assetLoader";
import { inferFigureKind, renderPortraitCanvas } from "../render/sprites";

export type AppScreen = "title" | "create" | "intro" | "playing";

export interface CreationDraftState {
  readonly classId: string;
  readonly name: string;
  readonly attributes: AttributeAllocation;
  readonly skillIds: readonly string[];
}

export interface TitleFlowViewState {
  readonly screen: AppScreen;
  readonly hasSave: boolean;
  readonly classCatalog: ClassCatalog;
  readonly skillCatalog: SkillCatalog;
  readonly draft: CreationDraftState;
  readonly selectedCharacterName: string;
  readonly selectedClassName: string;
  readonly prologueSlides: readonly ResolvedPrologueSlide[];
  readonly prologueSlideIndex: number;
}

export interface TitleFlowCallbacks {
  readonly onOpenCreate: () => void;
  readonly onContinue: () => void;
  readonly onBackToTitle: () => void;
  readonly onSelectClass: (classId: string) => void;
  readonly onChangeName: (name: string) => void;
  readonly onAdjustAttribute: (key: AttributeKey, delta: 1 | -1) => void;
  readonly onToggleSkill: (skillId: string) => void;
  readonly onConfirmCreate: () => void;
  readonly onProloguePrev: () => void;
  readonly onPrologueNext: () => void;
  readonly onPrologueSelectSlide: (index: number) => void;
  readonly onEnterFoundry: () => void;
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

function getSkillGlyph(skill: SkillDefinition): string {
  if (skill.vfx === "ember_bolt") return "✹";
  if (skill.vfx === "heal_shimmer") return "✚";
  if (skill.vfx === "arcane_pulse") return "◈";
  if (skill.vfx === "ward_shield") return "⛨";
  if (skill.vfx === "blight_dart") return "✦";
  return "⚔";
}

function createCreationSkillIcon(skill: SkillDefinition): HTMLElement {
  const iconKey = getSkillIconKey(skill.id, skill.vfx);
  if (!iconKey) {
    return el("span", "skill-glyph creation-glyph", getSkillGlyph(skill));
  }
  const img = document.createElement("img");
  img.className = "skill-icon-img creation-icon-img";
  img.src = getAssetPath(iconKey);
  img.width = 48;
  img.height = 48;
  img.alt = "";
  img.decoding = "async";
  img.draggable = false;
  img.onerror = () => {
    img.replaceWith(
      el("span", "skill-glyph creation-glyph", getSkillGlyph(skill))
    );
  };
  return img;
}

function formatCreationSkillEffect(
  skill: SkillDefinition,
  classDef: PlayableClassDefinition,
  bonusMeleeDamage: number,
  bonusSpellDamage: number
): string {
  if (skill.targetType === "ally") {
    const parts: string[] = [];
    if ((skill.healAmount ?? 0) > 0) {
      parts.push(`Heals ${skill.healAmount} HP`);
    }
    if (skill.buff) {
      parts.push(
        `${skill.buff.name} (-${skill.buff.damageReduction} dmg taken, ${skill.buff.durationRounds}r)`
      );
    }
    return parts.join(" · ");
  }

  const isMelee = skill.id === "melee_strike";
  const formula = isMelee ? classDef.meleeDamage : (skill.damage ?? "");
  const isPhysical =
    skill.damageType === "physical" || skill.damageType === "melee";
  const bonus = isPhysical ? bonusMeleeDamage : bonusSpellDamage;
  const dmgText = formatDiceAsRange(formula, bonus);
  const typeText = skill.damageType ? ` ${skill.damageType}` : "";

  if (skill.targetType === "tile_aoe") {
    const shape = skill.aoeRadius === 1 ? "5-tile cross" : `area`;
    const debuff = skill.debuff ? ` · ${skill.debuff.name}` : "";
    return `${dmgText}${typeText} · ${shape}${debuff}`;
  }
  return `${dmgText}${typeText}`;
}

export function createInitialCreationDraft(
  classCatalog: ClassCatalog
): CreationDraftState {
  const classes = getSortedPlayableClasses(classCatalog);
  const first = classes[0];
  return {
    classId: first.id,
    name: "",
    attributes: { vitality: 0, soulBreath: 0, power: 0, guile: 0 },
    skillIds: [...first.defaultSkills],
  };
}

export function draftToCreationConfig(
  draft: CreationDraftState
): CharacterCreationConfig {
  return {
    classId: draft.classId,
    name: draft.name,
    attributes: { ...draft.attributes },
    skillIds: [...draft.skillIds],
  };
}

export function renderTitleFlow(
  container: HTMLDivElement,
  view: TitleFlowViewState,
  callbacks: TitleFlowCallbacks
): void {
  if (view.screen === "playing") {
    container.replaceChildren();
    container.hidden = true;
    return;
  }

  container.hidden = false;
  container.replaceChildren();

  if (view.screen === "title") {
    const backdrop = el("div", "flow-backdrop flow-title-backdrop");
    const panel = el("div", "title-panel crpg-frame");

    const crest = el("div", "title-crest", "◆  ◇  ◆");
    const heading = el("h1", "title-heading", "Ashen Covenant");
    const subtitle = el(
      "p",
      "title-subtitle",
      "Bind living constructs. Weigh the Covenant's wrath. Survive the Foundry."
    );
    const divider = el("div", "title-divider");

    const actions = el("div", "title-actions");
    const newBtn = el("button", "crpg-btn title-primary-btn", "New Game");
    newBtn.type = "button";
    newBtn.onclick = callbacks.onOpenCreate;
    actions.appendChild(newBtn);

    if (view.hasSave) {
      const continueBtn = el(
        "button",
        "crpg-btn title-secondary-btn",
        "Continue"
      );
      continueBtn.type = "button";
      continueBtn.onclick = callbacks.onContinue;
      actions.appendChild(continueBtn);
    }

    const footnote = el(
      "div",
      "title-footnote",
      "Turn-based CRPG · Press F to toggle Combat · 1–4 for Skills"
    );

    panel.append(crest, heading, subtitle, divider, actions, footnote);
    backdrop.appendChild(panel);
    container.appendChild(backdrop);
    return;
  }

  if (view.screen === "create") {
    const classes = getSortedPlayableClasses(view.classCatalog);
    const selectedClass =
      view.classCatalog[view.draft.classId] ?? classes[0];
    const stats = computeCharacterStats(selectedClass, view.draft.attributes);
    const allSkills = getSortedPlayerSkills(view.skillCatalog);
    const selectedSkillCount = view.draft.skillIds.length;
    const canBegin = selectedSkillCount === STARTING_SKILL_COUNT;

    const backdrop = el("div", "flow-backdrop");
    const panel = el("div", "creation-panel crpg-frame");

    const header = el("div", "creation-header");
    const titleWrap = el("div");
    titleWrap.appendChild(el("h2", "creation-title", "Create Your Character"));
    titleWrap.appendChild(
      el(
        "p",
        "creation-subtitle",
        "Choose a discipline, spend 3 attribute points, and prepare 4 starting skills."
      )
    );
    header.appendChild(titleWrap);

    const summaryBar = el("div", "creation-summary");
    const displayName = sanitizeCharacterName(
      view.draft.name,
      selectedClass.name
    );
    summaryBar.appendChild(
      el("span", "summary-pill summary-pill-name", displayName)
    );
    summaryBar.appendChild(el("span", "summary-pill", `${stats.maxHp} HP`));
    summaryBar.appendChild(
      el("span", "summary-pill summary-pill-breath", `${stats.maxSoulBreath} Breath`)
    );
    summaryBar.appendChild(
      el("span", "summary-pill", `+${stats.combatBreathRegen}/t Regen`)
    );
    summaryBar.appendChild(el("span", "summary-pill", `${stats.maxAp} AP`));
    if (stats.armor > 0) {
      summaryBar.appendChild(
        el("span", "summary-pill", `Armor +${stats.armor}`)
      );
    }
    if (stats.bonusSpellDamage > 0) {
      summaryBar.appendChild(
        el("span", "summary-pill", `Spell +${stats.bonusSpellDamage}`)
      );
    }
    header.appendChild(summaryBar);
    panel.appendChild(header);

    // 1. Class picker
    const classSection = el("section", "creation-section");
    classSection.appendChild(el("div", "section-label", "1. Choose Class"));
    const classGrid = el("div", "class-grid");
    for (const cls of classes) {
      const active = cls.id === selectedClass.id;
      const card = el("button", `class-card${active ? " class-card-active" : ""}`);
      card.type = "button";
      card.onclick = () => callbacks.onSelectClass(cls.id);

      const headRow = el("div", "class-card-head");
      const portrait = el("canvas", "class-portrait-canvas");
      portrait.width = 52;
      portrait.height = 58;
      portrait.dataset.classId = cls.id;
      renderPortraitCanvas(
        portrait,
        inferFigureKind(cls.name, { isPlayer: true, playerClassId: cls.id })
      );
      headRow.appendChild(portrait);

      const headInfo = el("div", "class-card-head-info");
      const top = el("div", "class-card-top");
      top.appendChild(el("span", "class-card-name", cls.name));
      top.appendChild(el("span", "class-card-role", cls.archetype));
      headInfo.appendChild(top);
      headInfo.appendChild(el("div", "class-card-tagline", cls.tagline));
      headRow.appendChild(headInfo);
      card.appendChild(headRow);

      const statList = el("div", "class-stat-list");
      statList.appendChild(el("span", undefined, `${cls.maxHp} HP`));
      statList.appendChild(
        el("span", "stat-breath", `${cls.maxSoulBreath} Breath`)
      );
      statList.appendChild(el("span", undefined, `${cls.maxAp} AP`));
      statList.appendChild(
        el("span", undefined, `+${cls.combatBreathRegen} Breath/turn`)
      );
      statList.appendChild(
        el("span", undefined, `Melee: ${formatDiceAsRange(cls.meleeDamage)}`)
      );
      if (cls.armor > 0) {
        statList.appendChild(el("span", undefined, `+${cls.armor} Armor`));
      }
      if (cls.bonusSpellDamage > 0) {
        statList.appendChild(
          el("span", undefined, `+${cls.bonusSpellDamage} Spell Dmg`)
        );
      }
      if (cls.persuasionBonus > 0 || cls.loreBonus > 0) {
        statList.appendChild(
          el(
            "span",
            undefined,
            `+${cls.persuasionBonus} Persuasion & Lore`
          )
        );
      }
      card.appendChild(statList);
      classGrid.appendChild(card);
    }
    classSection.appendChild(classGrid);
    panel.appendChild(classSection);

    // 2. Name + 3-point Attribute allocator
    const midRow = el("div", "creation-mid-row");

    const nameSection = el("section", "creation-section");
    nameSection.appendChild(
      el("label", "section-label", "2. Character Name (Optional)")
    );
    const nameInput = el("input", "crpg-input");
    nameInput.type = "text";
    nameInput.maxLength = MAX_CHARACTER_NAME_LENGTH;
    nameInput.placeholder = selectedClass.name;
    nameInput.value = view.draft.name;
    nameInput.oninput = () => callbacks.onChangeName(nameInput.value);
    nameSection.appendChild(nameInput);

    const dialoguePreview = el("div", "dialogue-bonus-note");
    dialoguePreview.appendChild(
      el(
        "span",
        undefined,
        `Dialogue Skills: Persuasion ${stats.persuasion} · Lore ${stats.lore}`
      )
    );
    if (stats.bonusMeleeDamage > 0) {
      dialoguePreview.appendChild(
        el(
          "span",
          undefined,
          `Power Bonus: +${stats.bonusMeleeDamage} Damage to attacks & spells`
        )
      );
    }
    nameSection.appendChild(dialoguePreview);

    const attrSection = el("section", "creation-section");
    const attrHeader = el("div", "section-header-row");
    attrHeader.appendChild(
      el("div", "section-label", "3. Starting Attribute Points")
    );
    attrHeader.appendChild(
      el(
        "span",
        `points-badge${stats.pointsRemaining === 0 ? " points-badge-done" : ""}`,
        `${stats.pointsRemaining} / ${STARTING_ATTRIBUTE_POINTS} left`
      )
    );
    attrSection.appendChild(attrHeader);

    const attrRows: readonly {
      readonly key: AttributeKey;
      readonly label: string;
      readonly desc: string;
    }[] = [
      {
        key: "vitality",
        label: "Vitality",
        desc: `+${VITALITY_HP_PER_POINT} Max HP per point`,
      },
      {
        key: "soulBreath",
        label: "Soul-Breath",
        desc: `+${SOUL_BREATH_PER_POINT} Max Breath per point`,
      },
      {
        key: "power",
        label: "Power",
        desc: `+${POWER_DAMAGE_PER_POINT} Damage to attacks & spells`,
      },
      {
        key: "guile",
        label: "Guile",
        desc: `+${GUILE_CHECK_BONUS_PER_POINT} Persuasion & Lore per point`,
      },
    ];

    const attrList = el("div", "attr-list");
    for (const row of attrRows) {
      const val = view.draft.attributes[row.key];
      const item = el("div", "attr-row");

      const info = el("div", "attr-info");
      info.appendChild(el("div", "attr-name", row.label));
      info.appendChild(el("div", "attr-desc", row.desc));
      item.appendChild(info);

      const controls = el("div", "attr-controls");
      const minus = el("button", "crpg-btn attr-btn", "−");
      minus.type = "button";
      minus.disabled = val <= 0;
      minus.setAttribute("aria-label", `Decrease ${row.label}`);
      minus.onclick = () => callbacks.onAdjustAttribute(row.key, -1);

      const count = el("span", "attr-value", String(val));

      const plus = el("button", "crpg-btn attr-btn", "+");
      plus.type = "button";
      plus.disabled = stats.pointsRemaining <= 0;
      plus.setAttribute("aria-label", `Increase ${row.label}`);
      plus.onclick = () => callbacks.onAdjustAttribute(row.key, 1);

      controls.append(minus, count, plus);
      item.appendChild(controls);
      attrList.appendChild(item);
    }
    attrSection.appendChild(attrList);
    midRow.append(nameSection, attrSection);
    panel.appendChild(midRow);

    // 4. Skill Picker (choose 4 of 6)
    const skillSection = el("section", "creation-section");
    const skillHeader = el("div", "section-header-row");
    skillHeader.appendChild(
      el("div", "section-label", "4. Choose 4 Starting Skills")
    );
    skillHeader.appendChild(
      el(
        "span",
        `points-badge${canBegin ? " points-badge-done" : " points-badge-warn"}`,
        `${selectedSkillCount} / ${STARTING_SKILL_COUNT} chosen`
      )
    );
    skillSection.appendChild(skillHeader);

    const skillGrid = el("div", "creation-skill-grid");
    for (const skill of allSkills) {
      const slotIndex = view.draft.skillIds.indexOf(skill.id);
      const isSelected = slotIndex !== -1;
      const blocked = !isSelected && selectedSkillCount >= STARTING_SKILL_COUNT;

      const card = el(
        "button",
        `creation-skill-card skill-vfx-${skill.vfx}${isSelected ? " creation-skill-selected" : ""}`
      );
      card.type = "button";
      card.disabled = blocked;
      card.setAttribute("aria-pressed", isSelected ? "true" : "false");
      card.onclick = () => callbacks.onToggleSkill(skill.id);

      const top = el("div", "creation-skill-top");
      const left = el("div", "creation-skill-title-row");
      left.appendChild(createCreationSkillIcon(skill));
      left.appendChild(el("span", "creation-skill-name", skill.name));
      top.appendChild(left);
      top.appendChild(
        el(
          "span",
          `skill-pick-badge${isSelected ? " picked" : ""}`,
          isSelected ? `Slot ${slotIndex + 1}` : "Pick"
        )
      );
      card.appendChild(top);

      const metaParts = [
        `${skill.apCost} AP`,
        skill.sbCost > 0 ? `${skill.sbCost} Breath` : "No Breath",
        formatRangeLabel(skill.range),
      ];
      if (skill.cooldown > 0) {
        metaParts.push(`CD ${skill.cooldown}t`);
      }
      card.appendChild(el("div", "creation-skill-meta", metaParts.join(" · ")));
      card.appendChild(
        el(
          "div",
          "creation-skill-effect",
          formatCreationSkillEffect(
            skill,
            selectedClass,
            stats.bonusMeleeDamage,
            stats.bonusSpellDamage
          )
        )
      );
      card.appendChild(el("div", "creation-skill-desc", skill.description));

      skillGrid.appendChild(card);
    }
    skillSection.appendChild(skillGrid);
    panel.appendChild(skillSection);

    // Footer actions
    const footer = el("div", "creation-footer");
    const backBtn = el("button", "crpg-btn", "Back");
    backBtn.type = "button";
    backBtn.onclick = callbacks.onBackToTitle;

    const beginBtn = el(
      "button",
      "crpg-btn title-primary-btn",
      "Begin Descent"
    );
    beginBtn.type = "button";
    beginBtn.disabled = !canBegin;
    beginBtn.onclick = callbacks.onConfirmCreate;

    footer.append(backBtn, beginBtn);
    panel.appendChild(footer);

    backdrop.appendChild(panel);
    container.appendChild(backdrop);
    return;
  }

  // 3-Slide Prologue Overlay (post-character creation)
  const slides = view.prologueSlides;
  const totalSlides = Math.max(1, slides.length);
  const clampedIndex = Math.max(
    0,
    Math.min(totalSlides - 1, view.prologueSlideIndex)
  );
  const activeSlide = slides[clampedIndex];
  const isFirstSlide = clampedIndex === 0;
  const isLastSlide = clampedIndex >= totalSlides - 1;

  const backdrop = el("div", "flow-backdrop flow-prologue-backdrop");
  const scroll = el("div", "intro-scroll prologue-scroll crpg-frame");
  scroll.setAttribute("role", "dialog");
  scroll.setAttribute("aria-modal", "true");
  scroll.setAttribute("aria-label", activeSlide?.title ?? "Prologue");

  scroll.appendChild(el("div", "title-crest", "◆  ◇  ◆"));
  if (activeSlide) {
    scroll.appendChild(el("div", "prologue-kicker", activeSlide.kicker));
    scroll.appendChild(el("h2", "intro-title", activeSlide.title));
  } else {
    scroll.appendChild(el("h2", "intro-title", "The Foundry Indenture"));
  }
  scroll.appendChild(el("div", "title-divider"));

  const body = el("div", "intro-body");
  if (activeSlide) {
    if (isFirstSlide) {
      body.appendChild(
        el(
          "p",
          "prologue-character-lead",
          `${view.selectedCharacterName} — Indentured ${view.selectedClassName} of the Ash-Foundry`
        )
      );
    }
    for (const paragraph of activeSlide.paragraphs) {
      body.appendChild(el("p", undefined, paragraph));
    }
    if (activeSlide.classLine) {
      body.appendChild(el("p", "prologue-class-line", activeSlide.classLine));
    }
  }
  if (isLastSlide) {
    body.appendChild(
      el(
        "p",
        "intro-tip",
        "Tip: Speak with Taskmaster Brann, inspect your footlocker, and step through the eastern archway into the cellar."
      )
    );
  }
  scroll.appendChild(body);

  // Progress dots
  const progressRow = el("div", "prologue-progress-row");
  const dotsWrap = el("div", "prologue-dots");
  for (let i = 0; i < totalSlides; i++) {
    const dotClass =
      i === clampedIndex
        ? "prologue-dot prologue-dot-active"
        : i < clampedIndex
          ? "prologue-dot prologue-dot-done"
          : "prologue-dot";
    const dot = el("button", dotClass);
    dot.type = "button";
    dot.setAttribute("aria-label", `Prologue slide ${i + 1} of ${totalSlides}`);
    dot.setAttribute("aria-current", i === clampedIndex ? "step" : "false");
    const slideIdx = i;
    dot.onclick = () => callbacks.onPrologueSelectSlide(slideIdx);
    dotsWrap.appendChild(dot);
  }
  progressRow.appendChild(dotsWrap);
  progressRow.appendChild(
    el("span", "prologue-step-count", `${clampedIndex + 1} / ${totalSlides}`)
  );
  scroll.appendChild(progressRow);

  const actions = el("div", "intro-actions");
  const leftActions = el("div", "prologue-actions-left");
  const skipBtn = el("button", "crpg-btn", "Skip");
  skipBtn.type = "button";
  skipBtn.onclick = callbacks.onEnterFoundry;
  leftActions.appendChild(skipBtn);

  if (!isFirstSlide) {
    const prevBtn = el("button", "crpg-btn", "Back");
    prevBtn.type = "button";
    prevBtn.onclick = callbacks.onProloguePrev;
    leftActions.appendChild(prevBtn);
  }

  const nextBtn = el(
    "button",
    "crpg-btn title-primary-btn",
    isLastSlide ? "Enter Apprentice Quarters" : "Next"
  );
  nextBtn.type = "button";
  nextBtn.onclick = isLastSlide
    ? callbacks.onEnterFoundry
    : callbacks.onPrologueNext;

  actions.append(leftActions, nextBtn);
  scroll.appendChild(actions);

  scroll.appendChild(
    el(
      "div",
      "prologue-footer-hint",
      "Enter / Space: Next · Escape: Skip"
    )
  );

  backdrop.appendChild(scroll);
  container.appendChild(backdrop);
}
