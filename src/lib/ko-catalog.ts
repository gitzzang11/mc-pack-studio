import type { PackFilter } from "@/types/editor";

export interface CategoryMeta {
  id: string;
  label: string;
}

export interface TextureCatalogItem {
  path: string;
  name: string;
  koreanName: string;
  topGroup: "block" | "item" | "other";
  subCategoryId: string;
  subCategoryLabel: string;
  searchText: string;
}

export const ITEM_SUBCATEGORIES: readonly CategoryMeta[] = [
  { id: "all", label: "전체" },
  { id: "weapons-tools", label: "무기·도구" },
  { id: "armor-gear", label: "갑옷·장비" },
  { id: "food-crops", label: "음식·작물" },
  { id: "minerals-materials", label: "광물·재료" },
  { id: "potions-magic", label: "물약·마법" },
  { id: "transport-misc", label: "음반·탈것·기타" },
];

export const BLOCK_SUBCATEGORIES: readonly CategoryMeta[] = [
  { id: "all", label: "전체" },
  { id: "nature-terrain", label: "자연·지형" },
  { id: "wood-plants", label: "나무·식물" },
  { id: "ores-building", label: "광물·건축" },
  { id: "functional-redstone", label: "기능·레드스톤" },
];

export const OTHER_SUBCATEGORIES: readonly CategoryMeta[] = [
  { id: "all", label: "전체" },
  { id: "entity", label: "엔티티·몹" },
  { id: "gui", label: "GUI·인터페이스" },
  { id: "particle-effect", label: "입자·상태효과" },
  { id: "env-other", label: "환경·그림·기타" },
];

export const FOLDER_KO_LABELS: Record<string, string> = {
  assets: "에셋 (assets)",
  textures: "텍스처 (textures)",
  models: "모델 (models)",
  block: "블록 (block)",
  item: "아이템 (item)",
  entity: "엔티티 (entity)",
  gui: "GUI (gui)",
  particle: "입자 (particle)",
  painting: "그림 (painting)",
  mob_effect: "상태 효과 (mob_effect)",
  environment: "환경 (environment)",
  colormap: "색상표 (colormap)",
  trims: "갑옷 장식 (trims)",
  misc: "기타 (misc)",
  map: "지도 (map)",
  font: "글꼴 (font)",
  effect: "이펙트 (effect)",
};

const SUFFIX_TRANSLATIONS: [RegExp, string][] = [
  [/_side_overlay$/, "옆면 오버레이"],
  [/_front_on$/, "앞면·켜짐"],
  [/_front_honey$/, "앞면·꿀"],
  [/_top_sticky$/, "윗면·끈끈이"],
  [/_top_open$/, "윗면·열림"],
  [/_bottom_left$/, "하단·좌"],
  [/_bottom_right$/, "하단·우"],
  [/_top_left$/, "상단·좌"],
  [/_top_right$/, "상단·우"],
  [/_bottom$/, "아랫면"],
  [/_top$/, "윗면"],
  [/_front$/, "앞면"],
  [/_back$/, "뒷면"],
  [/_side$/, "옆면"],
  [/_end$/, "끝면"],
  [/_overlay$/, "오버레이"],
  [/_inner$/, "안쪽"],
  [/_outer$/, "바깥쪽"],
  [/_still$/, "정지"],
  [/_flow$/, "흐름"],
  [/_snow$/, "눈 덮임"],
  [/_open$/, "열림"],
  [/_on$/, "켜짐"],
  [/_off$/, "꺼짐"],
  [/_lit$/, "점화"],
  [/_broken$/, "파손"],
  [/_pulling_(\d+)$/, "당김 $1"],
  [/_stage_?(\d+)$/, "단계 $1"],
  [/_(\d{2})$/, "프레임 $1"],
  [/_(\d+)$/, "$1"],
];

const EXTRA_STEM_ALIASES: Record<string, string> = {
  destroy_stage: "파괴 균열",
  grass_block_side_overlay: "잔디 블록 (옆면 오버레이)",
  enchanted_glint_entity: "마법 부여 광택 (엔티티)",
  enchanted_glint_item: "마법 부여 광택 (아이템)",
  potion_overlay: "물약 (오버레이)",
  leather_helmet_overlay: "가죽 투구 (오버레이)",
  leather_chestplate_overlay: "가죽 튜닉 (오버레이)",
  leather_leggings_overlay: "가죽 바지 (오버레이)",
  leather_boots_overlay: "가죽 장화 (오버레이)",
  crossbow_standby: "쇠뇌 (대기)",
  crossbow_arrow: "쇠뇌 (화살 장전)",
  crossbow_firework: "쇠뇌 (폭죽 장전)",
  bow: "활",
  fishing_rod_cast: "낚싯대 (던짐)",
  spyglass_model: "망원경 (3D 모델)",
  trident_in_hand: "삼지창 (손 모델)",
  filled_map_markings: "채워진 지도 (표식)",
};

function lookupKoByStem(
  stem: string,
  topGroup: "block" | "item" | "other",
  koLang: Record<string, string>
): string | null {
  if (topGroup === "item") {
    return (
      koLang[`item.minecraft.${stem}`] ??
      koLang[`block.minecraft.${stem}`] ??
      null
    );
  }
  if (topGroup === "block") {
    return (
      koLang[`block.minecraft.${stem}`] ??
      koLang[`item.minecraft.${stem}`] ??
      null
    );
  }
  return (
    koLang[`entity.minecraft.${stem}`] ??
    koLang[`block.minecraft.${stem}`] ??
    koLang[`item.minecraft.${stem}`] ??
    null
  );
}

const ARMOR_MATERIAL_KO: Record<string, string> = {
  leather: "가죽",
  leather_overlay: "가죽 (오버레이)",
  chainmail: "사슬",
  iron: "철",
  gold: "금",
  golden: "금",
  diamond: "다이아몬드",
  netherite: "네더라이트",
  turtle_scute: "거북 등딱지",
  turtle: "거북 등딱지",
};

export function resolveTextureKoName(
  path: string,
  koLang: Record<string, string>
): string {
  const fileName = path.slice(path.lastIndexOf("/") + 1);
  const stem = fileName.replace(/\.png$/i, "");

  if (/\/equipment\/humanoid\/([^/]+)\.png$/i.test(path)) {
    const mat = path.match(/\/equipment\/humanoid\/([^/]+)\.png$/i)![1].toLowerCase();
    return `${ARMOR_MATERIAL_KO[mat] ?? mat} 갑옷 (착용 시트)`;
  }
  if (/\/equipment\/humanoid_leggings\/([^/]+)\.png$/i.test(path)) {
    const mat = path
      .match(/\/equipment\/humanoid_leggings\/([^/]+)\.png$/i)![1]
      .toLowerCase();
    return `${ARMOR_MATERIAL_KO[mat] ?? mat} 레깅스 (착용 시트)`;
  }
  if (/\/equipment\/wings\/elytra\.png$/i.test(path)) {
    return "겉날개 (착용 시트)";
  }
  if (/\/models\/armor\/([^/]+)_layer_([12])\.png$/i.test(path)) {
    const m = path.match(/\/models\/armor\/([^/]+)_layer_([12])\.png$/i)!;
    const mat = ARMOR_MATERIAL_KO[m[1].toLowerCase()] ?? m[1];
    return m[2] === "2" ? `${mat} 레깅스 (착용 시트)` : `${mat} 갑옷 (착용 시트)`;
  }

  if (EXTRA_STEM_ALIASES[stem]) {
    return EXTRA_STEM_ALIASES[stem];
  }

  const topGroup: "block" | "item" | "other" = /(^|\/)item\//i.test(path)
    ? "item"
    : /(^|\/)block\//i.test(path)
      ? "block"
      : "other";

  const direct = lookupKoByStem(stem, topGroup, koLang);
  if (direct) return direct;

  // 접미사를 단계적으로 제거해 원형 번역 + 한국어 상태/면 라벨 조합
  let base = stem;
  const tags: string[] = [];

  for (let pass = 0; pass < 3; pass++) {
    let matched = false;
    for (const [pattern, label] of SUFFIX_TRANSLATIONS) {
      const m = base.match(pattern);
      if (m) {
        const resolvedTag = m[1] ? label.replace("$1", m[1]) : label;
        tags.unshift(resolvedTag);
        base = base.slice(0, base.length - m[0].length);
        matched = true;

        const found = lookupKoByStem(base, topGroup, koLang);
        if (found) {
          return `${found} (${tags.join("·")})`;
        }
        break;
      }
    }
    if (!matched) break;
  }

  // Fallback: 가독성 있는 영문 타이틀 포맷
  return stem.replace(/_/g, " ");
}

function classifyItemSubCategory(stem: string): CategoryMeta {
  if (
    /(sword|axe|pickaxe|shovel|hoe|bow|crossbow|arrow|trident|mace|shield|fishing_rod|flint_and_steel|shears|brush|spyglass|wind_charge|firework|snowball|spectral_arrow|tipped_arrow|^egg$)/i.test(
      stem
    )
  ) {
    return { id: "weapons-tools", label: "무기·도구" };
  }
  if (
    /(helmet|chestplate|leggings|boots|elytra|armor_trim|smithing_template|horse_armor|wolf_armor|totem_of_undying)/i.test(
      stem
    )
  ) {
    return { id: "armor-gear", label: "갑옷·장비" };
  }
  if (
    /(apple|bread|beef|porkchop|chicken|mutton|rabbit|cod|salmon|tropical_fish|pufferfish|stew|soup|cake|cookie|pie|carrot|potato|beetroot|melon|berries|honey_bottle|milk_bucket|wheat|seeds|cocoa|sugar|kelp|chorus_fruit|pumpkin_pie|sweet_berries|glow_berries)/i.test(
      stem
    )
  ) {
    return { id: "food-crops", label: "음식·작물" };
  }
  if (
    /(diamond|emerald|ingot|raw_|nugget|shard|coal|charcoal|lapis|redstone|quartz|netherite|amethyst|copper|stick|feather|leather|rabbit_hide|string|bone|gunpowder|slime|ender_pearl|ender_eye|brick|flint|clay_ball|paper|prismarine|nautilus|heart_of_the_sea|nether_star|scute|honeycomb|ink_sac|dye|glowstone_dust|resin)/i.test(
      stem
    )
  ) {
    return { id: "minerals-materials", label: "광물·재료" };
  }
  if (
    /(potion|bottle|book|blaze|nether_wart|spider_eye|ghast_tear|magma_cream|phantom_membrane|breeze_rod|trial_key|ominous|dragon_breath|experience_bottle)/i.test(
      stem
    )
  ) {
    return { id: "potions-magic", label: "물약·마법" };
  }
  return { id: "transport-misc", label: "음반·탈것·기타" };
}

function classifyBlockSubCategory(stem: string): CategoryMeta {
  if (
    /(crafting_table|furnace|smoker|blast_furnace|anvil|enchanting|brewing|chest|barrel|shulker|piston|observer|dispenser|dropper|hopper|redstone|repeater|comparator|lever|door|trapdoor|torch|lantern|bell|rail|tnt|command|beacon|conduit|cauldron|composter|lectern|loom|grindstone|stonecutter|cartography|smithing|fletching|jukebox|note_block|respawn_anchor|lodestone|crafter|vault|trial_spawner|spawner|ladder|scaffolding|campfire|cake|bed|button|pressure_plate)/i.test(
      stem
    )
  ) {
    return { id: "functional-redstone", label: "기능·레드스톤" };
  }
  if (
    /(ore|bricks|terracotta|concrete|wool|glass|copper|quartz|prismarine|purpur|sandstone|blackstone|amethyst|iron_block|gold_block|diamond_block|emerald_block|lapis_block|coal_block|netherite_block|ancient_debris|sculk|bone_block|candle|tuff_bricks|resin_bricks)/i.test(
      stem
    )
  ) {
    return { id: "ores-building", label: "광물·건축" };
  }
  if (
    /(oak|spruce|birch|jungle|acacia|dark_oak|mangrove|cherry|bamboo|crimson|warped|pale_oak|log|planks|leaves|sapling|flower|poppy|dandelion|tulip|orchid|allium|azure|oxeye|cornflower|lily|rose|sunflower|lilac|peony|fern|mushroom|vine|cactus|kelp|coral|seagrass|spore|azalea|dripleaf|pitcher|torchflower|pumpkin|melon|hay_block|sugar_cane|sweet_berry|wheat|carrots|potatoes|beetroots|nether_wart|cactus|moss|bamboo)/i.test(
      stem
    )
  ) {
    return { id: "wood-plants", label: "나무·식물" };
  }
  return { id: "nature-terrain", label: "자연·지형" };
}

function classifyOtherSubCategory(path: string): CategoryMeta {
  if (/\/entity\//i.test(path)) {
    return { id: "entity", label: "엔티티·몹" };
  }
  if (/\/gui\//i.test(path)) {
    return { id: "gui", label: "GUI·인터페이스" };
  }
  if (/\/(particle|mob_effect|effect)\//i.test(path)) {
    return { id: "particle-effect", label: "입자·상태효과" };
  }
  return { id: "env-other", label: "환경·그림·기타" };
}

export function buildTextureCatalogItem(
  path: string,
  koLang: Record<string, string>
): TextureCatalogItem {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const stem = name.replace(/\.png$/i, "");
  const koreanName = resolveTextureKoName(path, koLang);

  const topGroup: "block" | "item" | "other" = /(^|\/)item\//i.test(path)
    ? "item"
    : /(^|\/)block\//i.test(path)
      ? "block"
      : "other";

  const sub =
    topGroup === "item"
      ? classifyItemSubCategory(stem)
      : topGroup === "block"
        ? classifyBlockSubCategory(stem)
        : classifyOtherSubCategory(path);

  return {
    path,
    name,
    koreanName,
    topGroup,
    subCategoryId: sub.id,
    subCategoryLabel: sub.label,
    searchText: `${koreanName} ${name} ${sub.label}`.toLowerCase(),
  };
}

export function getSubCategoriesForFilter(
  filter: PackFilter
): readonly CategoryMeta[] {
  if (filter === "item") return ITEM_SUBCATEGORIES;
  if (filter === "block") return BLOCK_SUBCATEGORIES;
  if (filter === "other") return OTHER_SUBCATEGORIES;
  return [];
}
