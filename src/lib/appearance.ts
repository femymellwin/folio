export const COLOR_COLLECTIONS = {
  iris: { name:"Iris & jade", ink:"#5246be", colors:["#7662CB","#3FA99E","#E5A16D","#9DB5DE","#C7B7EC"] },
  ocean: { name:"Ocean & periwinkle", ink:"#2d66a6", colors:["#3878C3","#3EB1C0","#E5AE70","#9B9DE1","#B5DDF0"] },
  orchid: { name:"Orchid & rosewater", ink:"#914a84", colors:["#A75797","#8A75CF","#E3A075","#D7A1BA","#A4B8DD"] },
  forest: { name:"Botanical & brass", ink:"#287762", colors:["#328C79","#84A65C","#BF8D52","#A6B9A2","#E4C7A1"] },
  cosmic: { name:"Sapphire & coral", ink:"#425bb9", colors:["#4C65CA","#25A8B2","#E88379","#9C8CDE","#F0BD90"] },
  nordic: { name:"Nordic twilight", ink:"#49678f", colors:["#5576A1","#68A69F","#D3A278","#9F9BC6","#B9C9DF"] },
  aurora: { name:"Electric Aurora", ink:"#6547F5", colors:["#6547F5","#00B8D9","#00C896","#FFB547","#FF6482"] },
  tropical: { name:"Tropical Prism", ink:"#0064d9", colors:["#0077FF","#00C9A7","#FF7961","#FFCA3A","#9467F5"] },
  bloom: { name:"Cosmic Bloom", ink:"#7646FF", colors:["#7646FF","#EC4899","#23B5E8","#20C997","#FF914D"] },
  candy: { name:"Digital Candy", ink:"#4c55d9", colors:["#5865F2","#FF659D","#2DD4BF","#FFAD60","#A78BFA"] },
  solar: { name:"Solar Spectrum", ink:"#b54420", colors:["#FF7043","#FFB300","#E84A8A","#7557E8","#00B8A9"] },
  velocity: { name:"Ocean Velocity", ink:"#0058cf", colors:["#006FFF","#00C2E0","#00C78C","#7C5CFC","#FF9866"] },
  botanical: { name:"Neo Botanical", ink:"#007b58", colors:["#00A878","#84CC16","#14B8A6","#8B5CF6","#F5A623"] },
  future: { name:"Prismatic Future", ink:"#4355F5", colors:["#4355F5","#D946EF","#06B6D4","#22C55E","#F97316"] },
  spring: { name:"Japanese Spring", ink:"#b63c6a", colors:["#EC6396","#7467E8","#28B8A0","#F5B942","#59A5F5"] },
  luxe: { name:"Spectrum Luxe", ink:"#6941E8", colors:["#6941E8","#009FE3","#00B894","#F6A623","#E94B78"] },
} as const;
export const GRADIENTS = {
  none:{name:"Palette wash",colors:[]},
  aurora:{name:"Aurora Fusion",colors:["#6547F5","#00D4FF"]},
  orchid:{name:"Orchid Sunset",colors:["#7646FF","#FF659D"]},
  tropical:{name:"Tropical Wave",colors:["#0077FF","#00E5A0"]},
  solar:{name:"Solar Flare",colors:["#FF6482","#FFCA3A"]},
  jade:{name:"Cosmic Jade",colors:["#6547F5","#00C896"]},
  peach:{name:"Peach Blossom",colors:["#EC6396","#FFB547"]},
  photon:{name:"Photon Energy",colors:["#00B8D9","#84CC16"]},
  royal:{name:"Royal Spectrum",colors:["#4355F5","#D946EF","#FF914D"]},
  iris:{name:"Iris Dream",colors:["#5865F2","#A78BFA","#F472B6"]},
  ocean:{name:"Ocean Aurora",colors:["#006FFF","#00C2E0","#00C896"]},
  candy:{name:"Candy Fusion",colors:["#FF659D","#A78BFA","#23B5E8"]},
  golden:{name:"Golden Prism",colors:["#FF7043","#FFCA3A","#FF6482"]},
} as const;
export const TEXTURES = ["petals","woven","diagonal","dots","waves","crosshatch","hexagon","scales","chevron","stars","contours","microgrid","none"] as const;
export const DISTRIBUTION_STYLES = {silk:"Silk mosaic",crystal:"Crystal treemap",ribbon:"Prism ribbon"} as const;
export type Texture = typeof TEXTURES[number];
export type Appearance = {collection:keyof typeof COLOR_COLLECTIONS;texture:Texture;distribution:keyof typeof DISTRIBUTION_STYLES;gradient:keyof typeof GRADIENTS;intensity:number};
export const DEFAULT_APPEARANCE:Appearance = {collection:"iris",texture:"petals",distribution:"silk",gradient:"none",intensity:65};
export const APPEARANCE_STORAGE_KEY = "folio:appearance:v1";
export const DEFAULT_APPEARANCE_JSON = JSON.stringify(DEFAULT_APPEARANCE);
export function parseAppearance(raw:string|null):Appearance {
  try {
    if(!raw || raw.length>4096)return {...DEFAULT_APPEARANCE};
    const value:unknown=JSON.parse(raw);
    if(!value || typeof value!=="object" || Array.isArray(value))return {...DEFAULT_APPEARANCE};
    const data=value as Record<string,unknown>;
    return {
      gradient:typeof data.gradient==="string" && Object.hasOwn(GRADIENTS,data.gradient) ? data.gradient as Appearance["gradient"] : DEFAULT_APPEARANCE.gradient,
      intensity:typeof data.intensity==="number" && Number.isFinite(data.intensity) ? Math.max(0,Math.min(100,Math.round(data.intensity))) : DEFAULT_APPEARANCE.intensity,
      collection:typeof data.collection==="string" && Object.hasOwn(COLOR_COLLECTIONS,data.collection) ? data.collection as Appearance["collection"] : DEFAULT_APPEARANCE.collection,
      texture:TEXTURES.includes(data.texture as Texture) ? data.texture as Texture : DEFAULT_APPEARANCE.texture,
      distribution:typeof data.distribution==="string" && Object.hasOwn(DISTRIBUTION_STYLES,data.distribution) ? data.distribution as Appearance["distribution"] : DEFAULT_APPEARANCE.distribution,
    };
  }catch{return {...DEFAULT_APPEARANCE};}
}
