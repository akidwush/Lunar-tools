# LIFE Phase 02 · Source-reviewed fitting and held-out evaluation

The follow-up starts at `48cd89298921bbb89cd4fa6f4fa2b8d7a9ed6dd6` on draft [PR #49](https://github.com/akidwush/Lunar-tools/pull/49). It extends the original [seven-source pilot](PHASE-02-REPORT.md). The isolated TypeScript core, Phase 03 Worker, UI, catalog and credentials retain their contracts. The product's `assessImageOrigin()` still uses the abstention baseline. This follow-up fits a research-only model inside the offline evaluation process.

## Frozen selection

[The per-image manifest](corpus/manifest.json) records the exact file SHA-256, source cluster and split, reported author, original and derivative licenses, archive reference, generator family and process. Some datasets expose JPEG previews via their public dataset viewer. For those rows, the hash pins that exact viewer representation. Neither pixels nor fitted parameters are checked into Lunar Tools.

| Partition | Camera photos | Human illustrations | Full AI generations | Intentional AI edits | Distinct source groups |
| --- | ---: | ---: | ---: | ---: | ---: |
| Fit | 8 | 10 | 6 | 2 | 26 |
| Calibration | 23 | 25 | 19 | 23 | 67 |
| Held-out test | 21 | 12 | 9 | 12 | 33 |

Each COCO ID groups its original and all derivatives across dataset providers. A matched camera photograph and its edited or caption-based synthetic counterpart share one split. Within a class, only one canonical example from a source group can fit or calibrate. Exact byte duplicates cannot cross splits. The validator forbids generator family overlap among **all three** partitions. Same-scene generator variants were excluded during selection. A supplemental thumbnail screen compared all 8,604 cross-partition image pairs. It returned zero candidates with both 64-bit horizontal difference-hash Hamming distance ≤4 and mean absolute 32 × 32 RGB byte difference ≤8. This screen can miss recrops, composites and more substantial edits.

- **Fit.** Pre-2017 COCO camera photos with an accessible matching CC BY 2.0 Flickr grant and named photographer. Pre-2019 Openclipart authors with public CC0 records. Six Commons FLUX full generations. Two local Gemini removals from different photographs, each with a documented source. One removes a foreground camera and the other removes a performer from a concert crop. [COCO annotations](https://cocodataset.org/#download) · [Openclipart public-domain terms](https://openclipart.org/faq) · [FLUX on Commons](https://commons.wikimedia.org/wiki/Category:Images_generated_by_Flux_(text-to-image_model))
- **Calibration.** DALL·E 3 full-generation Commons files, first-turn DALL·E 2 local edits from the published MagicBrush train/dev partitions, and the corresponding camera inputs. Every selected underlying MagicBrush photo matched a COCO record with license code 4 and a named, currently accessible CC BY 2.0 Flickr photo. MagicBrush's derivative work uses CC BY 4.0. Additional Openclipart authors are distinct from the training and test author groups. [MagicBrush card](https://huggingface.co/datasets/osunlp/MagicBrush) · [MagicBrush paper and data collection](https://osu-nlp-group.github.io/MagicBrush/) · [DALL·E 3 on Commons](https://commons.wikimedia.org/wiki/Category:Images_generated_by_DALL-E_3)
- **Held out.** Nine Shuttle-3 **full text-to-image** records from Tamarillo's named OOD split and the nine underlying camera subjects, grouped by the published COCO pair ID. Only verified code-4 COCO captions and photo references were selected. Twelve documented Stable Diffusion v2 inpainted targets and their corresponding camera crops come from InpaintCOCO's published test split. Its image license field and each matching COCO/Flickr record were checked per photo. The other 12 are pre-2019 human Openclipart works. [Tamarillo's dataset card](https://huggingface.co/datasets/Tamarillo/ai-image-forensics-bfree-2026) · [InpaintCOCO's process and licenses](https://huggingface.co/datasets/phiyodr/InpaintCOCO)

A Wikimedia file's named credit, declared model and license are publisher/contributor records. The Photo/AI labels are provenance labels for the named examples. The sampled archives do not represent the whole creator population. The photos in this benchmark are mainly Flickr-era COCO scenes and the human artwork consists largely of vector clipart. They do not cover modern phone pipelines or the range of anime, digital painting and raster art. The two fit examples for AI edits and the single held-out local edit family leave major gaps even when fitting succeeds.

## Reviewed exclusions

- The Tamarillo VAE skins and GPTTrace VAE or partial reconstruction rows were excluded from the intentional edit class. A VAE reconstruction is an encoding transformation. GPTTrace's mixed corpus grant also requires checking individual underlying sources. None of its rows were needed in the final selection. [GPTTrace image v2](https://huggingface.co/datasets/nakas/gpttrace-img-v2)
- The Art Institute's individual CC0 public-domain works and the mirror's CC BY 4.0 dataset license do not automatically extend to every work under the museum's umbrella. This comparison uses contemporary workflow evidence from pre-2019 clipart author records. No museum scans were included. [Art Institute open access](https://www.artic.edu/open-access/open-access-images) · [Data mirror](https://huggingface.co/datasets/links-ads/artic-dataset)
- TGIF has explicit localized inpainting methods and a CC BY-SA 4.0 corpus grant. The public file share returned a denied or unavailable individual-file response in this environment. No TGIF image or rights assumption was used. Rapidata's similarly named human-inpainted-object release contains manual contour annotations and was excluded from the AI edit class. [TGIF](https://github.com/IDLabMedia/tgif-dataset) · [Rapidata's annotation card](https://huggingface.co/datasets/Rapidata/coco-human-inpainted-objects)
- COCO's metadata is not a blanket license for image reuse. The acquisition discarded noncommercial, no-derivatives, missing grants, mismatched licenses and unavailable attribution records. It admitted only photographed sources with a matching license and credit on the original page. Model names and localized changes were confirmed from the dataset or original file description. Photo subjects with unrecoverable credit were not filled in from guesses. [COCO Terms of Use](https://cocodataset.org/#termsofuse)

## Measurement protocol

For the primary evaluation, each candidate is decoded via the local browser adapter, converted to sRGB and resized to a 512-pixel long side while retaining aspect ratio. The common representation flattens alpha over white and encodes JPEG at quality 0.86. The run calls this row `original` because it contributes one canonical observation per original source and label. These pixels are a matched-codec representation of the source, not untouched native bytes. The procedure reduces immediate format shortcuts. It cannot undo earlier compression, give two datasets identical framing, or remove semantic differences between clipart and photography.

The frozen held-out set also includes the native acquired representation, JPEG at 0.55 after canonicalization, resize to 55% of the canonical dimensions, and canonical pixels with container metadata withheld. Metadata withholding leaves the pixels identical. Within a matched camera/edited or camera/generated pair, the source subject or caption is shared. No unrelated matched-pair claim is made for clipart. Derivatives are counted separately for robustness and share their source ID. Primary metrics are per canonical observation and include the number of independent clusters. Pooled stress counts are not independent trials.

The fit uses the same six-coordinate Phase 02 evidence protocol. The separate calibration partition supplies class-conditional distance ranks. All four classes must have at least two usable fit sources and 19 usable calibration sources. Families are disjoint even between fit and calibration, so exchangeability is not assumed. The rank thresholds and group agreement are unchanged from the frozen protocol. Illustrations can lose evidence in the native transparency stress. Rates with zero denominators are reported as unavailable. Compatibility set inclusion is not a posterior calibration metric.

To reproduce, obtain the exact source representations in the manifest and save each under its `id` with the extension `.image` in a private directory beside a copy of `manifest.json`. The manifest used here has SHA-256 `8c047960a7ca5f85c0d0754b64ed12dd80a2214e3300a7a94fdd5a200f38c392`. Viewer-based files can be resolved from the recorded dataset revision, split, row and image column. A re-encoded archive asset must fail the digest check. Start `npm run dev -- --port 5173` and run `node --experimental-strip-types scripts/life-evaluate-corpus.ts /path/to/manifest.json 5173 > corpus-results.json` with repository Playwright Chromium installed. The runner allows only the loopback module server while analyzing files. It checks file hashes, declared rights, source IDs and all generator-family splits before reporting evaluation metrics. The full output contains numerical aggregates and per-observation decisions. It does not serialize a model.

## Observed results and release decision

Chromium `161.0.8219.4` decoded all 170 inputs. All canonical rows passed feature eligibility. The fit ran on 26 sources, with eligible class counts `8 / 10 / 6 / 2`. Independent per-class calibration counts were `23 / 25 / 19 / 23`. It satisfied the numerical sample floor for the experiment. [Machine-readable summary](corpus/results.json)

The fitted model made **zero final decisions** on **54 canonical observations from 33 source groups**. Coverage was **0%**. Of those inputs, 48 admitted several compatible labels. The remaining six produced a singleton that failed the cross-group agreement check. The compatibility sets contained the known label in 47 of 54 cases (87.0%) and had a mean size of 3.44 labels out of four. The 95% rank threshold offered no held-out coverage guarantee under generator and domain shift.

| Canonical held-out domain | Observations | Uncertain | Decided FP / FN | Missed including abstention | True label in set |
| --- | ---: | ---: | ---: | ---: | ---: |
| Photography | 21 | 21 | 0 / 0 | 21 | 15 / 21 |
| Human illustration | 12 | 12 | 0 / 0 | 12 | 12 / 12 |
| AI-generated | 9 | 9 | 0 / 0 | 9 | 9 / 9 |
| AI-edited | 12 | 12 | 0 / 0 | 12 | 11 / 12 |

Precision, accuracy, and recall among decisions are undefined. Counting unanswered cases as misses gives 0% recall in every class. In particular, zero FP among decisions provides no evidence of a low false-alarm rate in a detector that never decides. Coverage was 0/9 for Shuttle-3 and 0/12 for Stable Diffusion v2 inpainting. Under the canonical codec, the photography true label was absent from six of 21 compatibility sets despite final abstention.

| Held-out condition | Decided / tested | Eligible for ranks | Known label in ranked set |
| --- | ---: | ---: | ---: |
| Canonical | 0 / 54 | 54 | 47 / 54 |
| JPEG recompression | 0 / 54 | 54 | 46 / 54 |
| Resize | 0 / 54 | 54 | 49 / 54 |
| Metadata withheld | 0 / 54 | 54 | 47 / 54 |
| Native acquired representation | 0 / 54 | 45 | 39 / 45 |

The native run lost nine inputs to evidence gates, all human illustrations. Eight had insufficient opaque coverage. The metadata-withheld results match the canonical decisions and compatibility sets exactly. The 270 held-out outcomes are dependent views of the same 33 source groups. No probability calibration, general real-world accuracy or reliable detection threshold can be inferred.

The experimental fit therefore remains unshipped. The catalog and Worker continue to use the existing abstention path, and LIFE's report displays measured evidence with **Tidak pasti**. The observed failure is empirical, even though the fit cleared the minimum sample floor. A subsequent validation would need independent examples of localized edits across more generator families and more variation in camera and artistic sources. Adjustments based on this test would need a new held-out evaluation.

## Change and validation record

- The calculation changes are confined to LIFE's research evaluator and browser benchmark helper. They add generator-family isolation across fit, calibration and test, paired source handling, and usable class counts. The corpus manifest, aggregate and report are additions. Phase 01 math, the Phase 03 workspace, production configuration, package dependencies and database have no changes in this follow-up.
- The TypeScript app, evaluator and tools-server checks, frontend build, 28 LIFE Node tests and three offline LIFE Chromium flows passed locally. The smoke tests followed catalog access, then real local import, cancel, replacement and result. Guest and malformed-file checks passed. Existing screenshots in the PR's Chromium artifacts show the workspace at 360, 390, 412 and 1440 pixels. Physical Android and iOS were not tested.
- Commits and exact CI outcomes are tracked on draft [PR #49](https://github.com/akidwush/Lunar-tools/pull/49). Work remains on `feat/life-phase-01-forensics-core`. No production activation, account change, deployment, migration or merge was performed.
