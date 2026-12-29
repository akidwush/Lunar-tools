# LIFE Phase 02 · Evidence fusion and pilot evaluation

This document records the original convenience pilot. The later, source-reviewed fitting and disjoint evaluation are documented separately. [Corpus calibration report](PHASE-02-CALIBRATION.md)

Phase 02 extends Phase 01 commit `eb3b091e7aa5ffe377b78c75678d9015ce3ed2b3` on the same work branch. `analyzeImage()` still returns `LifeReport` with `classification: 'not_evaluated'`. The separate origin interface returns evidence and a discriminated `uncertain` or `classified` decision. The application ships without fitted parameters and always abstains. Calibration and real-world classification remain unvalidated.

## Evidence and decision protocol

| Overview group | Phase 01 measurements | Confounders |
| --- | --- | --- |
| Frequency | Spectral flatness, peak energy fraction | Resize, compression and repeated patterns |
| Structure | Sobel edge density, uniform LBP fraction | Flat-color art, subject matter and sharpening |
| Residual | Residual standard deviation and horizontal Pearson correlation at lag 1 | Blur, grain, compression and contours |

Evidence requires a 32-pixel minimum overview side, at least 256 samples per feature, at least 80% fully opaque source and overview coverage, and compatible decoded and header dimensions when available. These are conservative eligibility checks for this schema. Their effect on accuracy has yet to be evaluated. Partial evidence remains visible even when the fit cannot use it. EXIF, software tags and provenance declarations supply zero classification weight. An image with missing EXIF or C2PA can produce the same vector as one with those carriers.

The experimental fit uses independent, labeled originals. It estimates the pooled training standard deviation `s[j]` per coordinate and centroid `c[k,j]` per class. Squared standardized differences `(x[j] - c[k,j])² / s[j]²` are averaged first by group, then over the three groups. For class `k`, the rank against `n` independent calibration scores is `(1 + count(calibrationDistance >= observedDistance)) / (n + 1)`. Labels enter the compatibility set when the rank is greater than `0.05`. This cutoff determines finite-sample rank resolution, with a minimum of 19 calibration originals per class. It is not a posterior or a validated real-world operating point. Missing features, invalid fits, empty or multi-label sets, and ties or disagreements between groups lead to abstention. Adding agreement checks further changes decision coverage. Source and generator shift can violate exchangeability, so no empirical 95% guarantee is claimed. Fitting and ranking are linear in the number of examples with six coordinates and four classes fixed. [A Gentle Introduction to Conformal Prediction and Distribution-Free Uncertainty Quantification](https://arxiv.org/abs/2107.07511)

## Sources and split

The convenience sample has seven independent original IDs. Two are NASA archive photographs, two predate modern generative imaging and have documented Inkscape authorship, two are explicitly labeled generated outputs, and one separately documents an edited panel. Labels follow the archive and contributor descriptions. The original edited image's full chain of custody is unavailable. Two photographs share a narrow NASA archive domain, and the illustration sample does not represent anime, digital painting or a broad range of art. Treat this as a pipeline and eligibility pilot.

| ID | Label and credit | Archive and license |
| --- | --- | --- |
| `earthrise` | Photography, NASA / William Anders, Apollo 8, 1968 | PD-USGov-NASA. [Commons file](https://commons.wikimedia.org/wiki/File:Earth-moon.jpg) |
| `apollo-11` | Photography, NASA Apollo 11 team, 1969, reproduced from slide | PD-USGov-NASA. [Commons file](https://commons.wikimedia.org/wiki/File:Apollo-11_nasa_540.jpg) |
| `guitar` | Human illustration, boobaloo / Open Clip Art Library, 2010 | Open Clip Art Library public domain. [Commons file](https://commons.wikimedia.org/wiki/File:Guitar_inkscape.png) |
| `bevels` | Human illustration, Nevit Dilmen, 2011 | CC0 1.0. [Commons file](https://commons.wikimedia.org/wiki/File:Inkscape_filters_Bevels.png) |
| `sd-astronaut` | AI-generated, Asanagi, Stable Diffusion, 2022 | CC0 1.0 as declared. [Commons file](https://commons.wikimedia.org/wiki/File:A_depiction_of_an_astronaut_riding_a_horse_2022-08-28.png) |
| `dalle-empty-plate` | AI-generated, DALL·E 3 as declared by the contributor, 2024 | CC0 1.0 as declared. [Commons file](https://commons.wikimedia.org/wiki/File:An_angry_man_with_an_empty_plate,_hungry.jpg) |
| `sd-inpainting` | AI-edited, Ali Salesi, Stable Diffusion Guided Inpainting, 2023. Only the contributor's inpainted right panel is used | CC BY-SA 4.0. Experimental modifications include cropping the right panel, resize and JPEG encoding. [Commons file](https://commons.wikimedia.org/wiki/File:Stable_Diffusion_Inpainting.png) · [License](https://creativecommons.org/licenses/by-sa/4.0/) |

No source image or derivative is distributed in this PR. Original file URLs and SHA-256 are pinned in `tests/origin-sources.ts`. GenImage and the edited-image RewardEdit and GPT-Image-Edit releases were reviewed as leads. Their release terms or underlying image provenance need separate clearance before model use in Lunar. Synthbuster also needs the individual dataset and underlying reference-image terms reviewed before use. None contributed examples or model parameters. [GenImage](https://github.com/GenImage-Dataset/GenImage) · [RewardEdit](https://huggingface.co/datasets/Gstar666/RewardEdit) · [GPT-Image-Edit](https://huggingface.co/datasets/UCSC-VLAA/GPT-Image-Edit-1.5M) · [Synthbuster](https://zenodo.org/records/10066460)

All seven source IDs and both generator families (`stable-diffusion`, `dall-e`) are held in test, with zero original sources in fit or calibration. The split validator rejects source overlap across splits and generator overlap between development and held-out test. It relies on reviewers correctly grouping derivatives and documenting generator family attribution. This pilot does not estimate generalization from one trained generator family to another.

## Reproduction and observations

1. Obtain each exact original linked by `PILOT_SOURCES`, save it as `<id>.image` in a private local directory, and stop network acquisition. The harness rejects modified bytes.
2. Start `npm run dev -- --port 5173` in the repo. With Playwright Chromium installed, run `node --experimental-strip-types scripts/life-evaluate.ts /path/to/local-sources 5173 > pilot.json`. The only allowed HTTP origin during this run is the loopback Vite harness. Image operations use Chromium Canvas locally.
3. Read `fit`, `test`, `measured` and `timing` in the JSON. Observations cover original, JPEG at encoder quality 0.55 (transparency flattened over white), high-quality resize at 0.55, and identical decoded pixels with source bytes and file metadata withheld. The last is a counterfactual metadata-input test with no pixel or re-encoding change. The inpainting crop has no original container metadata after cropping.

Chromium `161.0.8219.4` processed all 28 observations. Counts are observations, including related edits, with independent originals shown separately.

| Domain | Originals | Observations | Uncertain | Decided FP / FN | Misses including abstention |
| --- | ---: | ---: | ---: | ---: | ---: |
| Photography | 2 | 8 | 8 | 0 / 0 | 8 |
| Human illustration | 2 | 8 | 8 | 0 / 0 | 8 |
| AI-generated | 2 | 8 | 8 | 0 / 0 | 8 |
| AI-edited | 1 | 4 | 4 | 0 / 0 | 4 |

Decision coverage was `0/28`. Precision, recall among decisions, accuracy among decisions, and calibration set inclusion are undefined. Recall counting abstentions as missed positives is zero in each class. Per-variant coverage was `0/7` in all four variants. Stable Diffusion had `0/8` decisions, DALL·E had `0/4`, and the human-source cohorts had `0/16`. No predicted probabilities were issued, so Brier score and expected calibration error are inapplicable. Twenty-five observations supplied a complete vector. Withholding metadata preserved all six measured pixel features where available. The transparent guitar lost evidence availability in its original, resized and metadata-withheld variants, while the white-background JPEG supplied a complete vector. That JPEG changes opacity and coding simultaneously.

The Node tests exercise numerical wiring, synthetic separated clusters, no-fit behavior, missing or inconsistent evidence, compatibility sets, split leakage and FP/FN accounting. Synthetic separability measures code correctness only. A real deployment fit requires more rights-reviewed, diverse independent examples in every class, verified edit provenance, a source-grouped calibration set, fully held-out generator families, and uncertainty and error reporting at source level. Do not enable class decisions based on this pilot.
