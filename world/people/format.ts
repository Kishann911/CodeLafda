/** Shared by the offline converter (tools/people.mts) and the game: the skeleton, the parts of a person and the file layout. */
export interface Bone { name: string; parent: number }
const chain = ["hips", "spine<hips", "chest<spine", "upper<chest", "neck<upper", "head<neck", "jaw<head", "lidL<head", "lidR<head", "eyeL<head", "eyeR<head", ...["L", "R"].flatMap((s) => [`clav${s}<upper`, `arm${s}<clav${s}`, `fore${s}<arm${s}`, `twist${s}<fore${s}`, `hand${s}<twist${s}`, `fingers${s}<hand${s}`, `tips${s}<fingers${s}`, `thumb${s}<hand${s}`]), ...["L", "R"].flatMap((s) => [`thigh${s}<hips`, `shin${s}<thigh${s}`, `foot${s}<shin${s}`, `toes${s}<foot${s}`])];
const names = chain.map((c) => c.split("<")[0]);
export const BONES: readonly Bone[] = chain.map((c) => { const [name, parent] = c.split("<"); return { name, parent: parent ? names.indexOf(parent) : -1 }; });
export const boneId = (name: string) => names.indexOf(name);
export const PART = { face: 0, skin: 1, top: 2, bottom: 3, shoe: 4, hair: 5, eye: 6, brow: 7, lanyard: 8, glasses: 9 } as const;
/** Pictures, all 512 by 512, one per layer. */
export const PEOPLE_LAYERS = ["skin-m-face", "skin-m-body", "skin-f-face", "skin-f-body", "male_casualsuit03", "male_casualsuit04", "male_casualsuit05", "shoes01", "shoes06", "short01", "short02", "short03", "short04", "bob02", "long01", "ponytail01", "braid01", "brow1", "brow2", "eye"] as const;
export const HAIR_STYLES = ["short01", "short02", "short03", "short04", "bob02", "long01", "ponytail01", "braid01"] as const;
/** Positions are stored as whole numbers: metres times this. */
export const POSITION_SCALE = 17000;
export interface PeopleHeader {
  meshes: { name: string; verts: number; near: number; far: number; layers: Record<number, number>; extra: number[] }[];
  bodies: { figure: "m" | "f"; build: number; joints: [number, number, number][]; height: number }[];
  /** Average colour of each skin picture, so that it can be tinted to any tone. */
  means: Record<number, number[]>;
}
