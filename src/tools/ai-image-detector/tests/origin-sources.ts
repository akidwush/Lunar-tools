import type { Origin } from '../origin/classifier.ts';

interface PilotSource {
  readonly id: string;
  readonly label: Origin;
  readonly family?: string;
  readonly title: string;
  readonly archive: string;
  readonly sha256: string;
  readonly credit: string;
  readonly rights: string;
  readonly cropRightHalf?: true;
}

/** Small convenience set for held-out baseline evaluation. No source images are bundled. */
export const PILOT_SOURCES: readonly PilotSource[] = [
  {
    id: 'earthrise', label: 'photography', title: 'Earth-moon.jpg',
    archive: 'https://upload.wikimedia.org/wikipedia/commons/5/5c/Earth-moon.jpg',
    sha256: 'df528e70dd7313cbc88c78cc174c9cb5a07eff344431dcad988b2f1f317a9180',
    credit: 'NASA / William Anders, Apollo 8 (1968)', rights: 'PD-USGov-NASA',
  },
  {
    id: 'apollo-11', label: 'photography', title: 'Apollo-11_nasa_540.jpg',
    archive: 'https://upload.wikimedia.org/wikipedia/commons/5/58/Apollo-11_nasa_540.jpg',
    sha256: '90e6b4e0ff698e2d09fa8311e578ff461f03e5106fac900f411d743e7ef37c79',
    credit: 'NASA Apollo 11 team (1969), reproduction from slide', rights: 'PD-USGov-NASA',
  },
  {
    id: 'guitar', label: 'human-illustration', title: 'Guitar_inkscape.png',
    archive: 'https://upload.wikimedia.org/wikipedia/commons/e/ea/Guitar_inkscape.png',
    sha256: '9987dcfd33bbffb4b2ae8940a3d372c04fd33adffe49d89f0b2e102127c22e2e',
    credit: 'boobaloo / Open Clip Art Library, Inkscape raster (2010)', rights: 'Open Clip Art Library public-domain dedication',
  },
  {
    id: 'bevels', label: 'human-illustration', title: 'Inkscape_filters_Bevels.png',
    archive: 'https://upload.wikimedia.org/wikipedia/commons/6/62/Inkscape_filters_Bevels.png',
    sha256: '9b33217eda8a723f13f9ad1f4bda90b3f503cc9c67ae35d447c12dc774c963a9',
    credit: 'Nevit Dilmen, Inkscape illustration (2011)', rights: 'CC0-1.0',
  },
  {
    id: 'sd-astronaut', label: 'ai-generated', family: 'stable-diffusion', title: 'A_depiction_of_an_astronaut_riding_a_horse_2022-08-28.png',
    archive: 'https://upload.wikimedia.org/wikipedia/commons/d/d3/A_depiction_of_an_astronaut_riding_a_horse_2022-08-28.png',
    sha256: 'ef8121720de21694781a3b999058b3faf247272cb3e713e7e46843651bdf5bfd',
    credit: 'Asanagi / Stable Diffusion, uploader declaration (2022)', rights: 'CC0-1.0',
  },
  {
    id: 'dalle-empty-plate', label: 'ai-generated', family: 'dall-e', title: 'An_angry_man_with_an_empty_plate,_hungry.jpg',
    archive: 'https://upload.wikimedia.org/wikipedia/commons/8/8b/An_angry_man_with_an_empty_plate%2C_hungry.jpg',
    sha256: 'ccdd979d0e7741425b2a7fa667f6e2e5b3d526d9f2aa423a73c5a84f650de520',
    credit: 'DALL·E 3, declared by the Wikimedia uploader (2024)', rights: 'CC0-1.0',
  },
  {
    id: 'sd-inpainting', label: 'ai-edited', family: 'stable-diffusion', title: 'Stable_Diffusion_Inpainting.png',
    archive: 'https://upload.wikimedia.org/wikipedia/commons/f/f7/Stable_Diffusion_Inpainting.png',
    sha256: '4d637dc19f24f387a05a1f2a5944ba52b6d6c1d27344ff055baf95a5a42b5150',
    credit: 'Ali Salesi, Stable Diffusion Guided Inpainting (2023), right panel only', rights: 'CC-BY-SA-4.0',
    cropRightHalf: true,
  },
];
