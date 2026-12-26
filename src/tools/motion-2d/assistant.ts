import type { Binding, Fabric, Layer, Rig, Role } from './types.ts';

type Advice = { role?: Role; bind?: number; reason: string; uncertain: boolean; fabric?: Fabric; followFace?: boolean };
import { brow, hair, components } from './rig.ts';
import { fabricDefaults } from './cloth.ts';

// Recommendations are computed from the imported art, never from the current
// binding alone. Unknown silhouettes are suggestions only, not automatic edits.
export function recommend(layer: Layer, original: Binding, rig: Rig): Advice {
  const { name, box: b } = layer,
    { face } = rig;
  const parts = (layer.parts ??= components(layer));
  const main = parts[0] || b;
  const mid = main.x + main.w / 2,
    y = main.y + main.h / 2;
  const nearHead = Math.abs(mid - face.x) < face.w && Math.abs(y - face.y) < 0.8 * face.h;
  const pair =
    parts[1] &&
    parts[1].area > (parts[0]?.area ?? main.w * main.h) * 0.35 &&
    Math.abs(parts[1].y - main.y) < 0.25 * face.h &&
    (mid - face.x) * (parts[1].x + parts[1].w / 2 - face.x) < 0;
  let role = original.role,
    bind = original.bind,
    uncertain = false;
  if (role === 'static' && !brow(layer) && !/background|latar|\bbg\b|shadow|bayangan/i.test(name)) {
    uncertain = true;
    if (nearHead && main.h > 1.65 * main.w && main.w < face.w * 0.35) {
      role = pair ? 'earring' : 'ornament';
      bind = 4;
    } else if (nearHead && main.w < face.w * 0.6 && main.h < face.h * 0.6) {
      role = 'face';
      bind = 4;
    } else if (
      main.y >= face.y + face.h * 0.32 &&
      main.w >= face.w * 0.85 &&
      main.h > face.h * 0.55 &&
      main.w >= main.h * 0.65
    ) {
      role = 'cloth';
      bind = -1;
    } else
      return {
        uncertain,
        reason: 'Bentuk belum cukup jelas. Tentukan jenisnya di Layer sebelum mengatur gerak.',
      };
  }
  const fabric = role === 'cloth' ? fabricDefaults(name) : undefined;
  const reasons: Partial<Record<Role, string>> = {
      cloth: uncertain
        ? 'Bentuk lebar di bawah wajah mungkin berupa kain.'
        : 'Tahan bagian atas dan biarkan ujung kain bergerak mengikuti angin.',
      headwear: original.chains.length
        ? 'Bagian panjang berayun dari kait. Bagian lebar tetap di kepala.'
        : 'Bentuk lebar mengikuti kepala tanpa ayunan tambahan.',
      arm: 'Jika titik meleset, pilih Pasang ulang lalu ketuk bahu, siku, dan pergelangan secara berurutan.',
      ear: 'Telinga mengikuti kepala agar tetap sejajar dengan wajah.',
      earring: uncertain
        ? 'Dua bentuk panjang di sisi wajah mungkin anting.'
        : 'Gantung anting pada kepala dengan ayunan terpisah.',
      ribbon: 'Tahan simpul dan biarkan ujung pita tertiup angin.',
      necklace: 'Ikuti dada dan beri ayunan ringan di ujung kalung.',
      ornament: uncertain
        ? 'Bentuk memanjang dekat kepala mungkin hiasan gantung.'
        : 'Beri ayunan pada ujung ornamen dari titik kait.',
      eye: 'Ikuti kepala dan sesuaikan kedipan dengan kelopak.',
      mouth: 'Ikuti kepala. Aktifkan Gerak mulut di Gerak untuk animasi bibir.',
      body: 'Gunakan perpaduan bone tubuh untuk napas dan ayunan.',
      face: uncertain
        ? 'Detail kecil dekat wajah mungkin perlu mengikuti kepala.'
        : 'Jaga posisi wajah terhadap kepala.',
      static: brow(layer)
        ? 'Alis mengikuti kepala dan ekspresi.'
        : 'Pertahankan posisi latar saat karakter bergerak.',
    };
  const reason = reasons[role] || (hair(role) ? 'Tahan akar di kepala dan gerakkan helai dengan angin.' : '');
  return { role, bind, reason, uncertain, fabric, followFace: original.followFace };
}

export function matchesAdvice(cfg: Binding, advice: Advice) {
  if (!advice.role || cfg.role !== advice.role || cfg.bind !== advice.bind) return false;
  if (advice.fabric && (cfg.fabric?.pin !== advice.fabric.pin || cfg.fabric?.sway !== advice.fabric.sway))
    return false;
  if (cfg.role === 'arm' && !!cfg.followFace !== !!advice.followFace) return false;
  return true;
}
