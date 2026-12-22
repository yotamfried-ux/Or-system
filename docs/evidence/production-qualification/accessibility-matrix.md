# Accessibility engineering matrix

17 December 2026 • engineering scope • no conformance or legal certification

## Israeli sources and application

The following official sources were inspected via indexed page and PDF extracts. A legal reviewer should reconcile the current gazetted text, operator facts and applicable provisions before any statement of compliance. No exemption was assumed.

* [Equal Rights for Persons with Disabilities Law, amendments](https://www.gov.il/he/pages/the_equal_law_amendments) and the [Commission service overview](https://www.gov.il/he/pages/accessible_service_intro_regs_procdure_timetables) establish the service-accessibility context. Record who provides each service and the required point of contact.
* [Accessibility Adjustments to Services Regulations, 2013](https://www.gov.il/BlobFolder/guide/accommodating_service_providing_rules/he/sitedocs_service_acessibility_regulations.pdf), [National Insurance copy](https://www.btl.gov.il/Laws1/02_0041_100100.pdf) and [Commission web guidance](https://www.gov.il/he/Departments/Guides/website_accessibility?chapterIndex=1) cover the internet-service provisions in Regulation 35 and related clauses. The guide lists the 26 October 2017 amendment and a 16 March 2026 update. Review the landing site, signed service, forms, private content, documents, embedded media and third-party services separately. Verify applicability, reporting and remediation deadlines with counsel. The older PDF extraction has unreliable digit ordering.
* Regulation 35ה addresses prominent accessibility statements, actual adjustments, a way to report difficulties or request an alternative and coordinator details when appointment is required. Also review Regulations 34 and 91(ה). The public footer links to /accessibility. The fallback statement at b61a204 names a subset of implemented adjustments and unfinished reviews. A telephone and a user-initiated WhatsApp link use the confirmed business configuration, including with approved content present. The business contact is not identified as a coordinator. No message was sent. Confirm real handling, alternate formats, response process, legal wording, coordinator applicability and placement inside the service.
* [Standards Institution Part 1](https://www.sii.org.il/he/lobby/standardization/standard-page?id=6751) identifies the 28 September 2023 edition with zero amendment sheets on the retrieved listing. [Government copy](https://www.gov.il/BlobFolder/legalinfo/israeli_accessibility_standards_pdf/he/sitedocs_si-5568-1-september-2023.pdf) supersedes May 2021. Cover web content and interactive forms, including custom controls, media alternatives and all states. Check Israeli modifications clause by clause before signoff.
* [Part 2 listing](https://www.sii.org.il/he/lobby/standardization/standard-page?id=6753) also reports 28 September 2023 and zero amendment sheets. The [older government document](https://www.gov.il/BlobFolder/legalinfo/israeli_standard_5598_2/he/sitedocs_israeli_stanard_5568_2_accessible_digital_documents.pdf) is dated May 2020. Use the [current catalog and clarification](https://www.sii.org.il/he/lobby/standardization/puublic-standards) for download review. The listing separates downloadable digital documents from interactive forms under Part 1. Inspect downloadable spreadsheets, notices and measurement material for reading order, meaningful headers, language, alternative representations and equivalent access. Successful workbook parsing verifies content only.

## Primary texts reviewed again on 17 December 2026

Read the two full Standards Institution Word files, its spreadsheet guidance and the two National Insurance Institute consolidated PDFs. Source hashes are below. The gov.il landing pages delivered a JavaScript shell during this check. No exemption has been assumed. A specialist must confirm current gazette amendments, actual provider and employment facts, turnover, service scope, coordinator appointment, approved notice and accessible alternatives in operation.

| Source and provision | Engineering application and outstanding evidence |
|---|---|
| [Equal Rights for Persons with Disabilities Law, 1998](https://www.btl.gov.il/Laws1/00_0041_000000.pdf) §§19ב, 19י–19יב, Second Schedule item 5 | Sports services are expressly listed. Include the public site, registration, authentication, member-only training and support, and the coach tools delivering those services. Physical facilities and actual provision require an operator review. |
| Law §19מב and [Service Accessibility Adjustments Regulations](https://www.btl.gov.il/Laws1/02_0041_100100.pdf) §§34, 91 | Check the 25-employee coordinator threshold and any other relevant duties with the provider. When required, publish the appointed person's name, office and contact routes. Keep adjustments, available aids, means of requesting alternatives and information on interruptions current. The business phone alone does not establish appointment. |
| §§35, 35א | Apply the relevant Internet standard at AA under the regulations. Include downloadable documents prepared since 26 October 2017 and interactive forms. Review accompanying explanations prepared after 26 October 2015. Record receipt of barriers, provide alternative access promptly, and resolve within a reasonable time subject to the 60-day outer limit under §35א(d). Do not wait for complaints to fix known defects. |
| §§35ב, 35ג | Provide accessible entry for third-party material, such as image descriptions. Identify commissioned content separately. Assess app provisions and native OS accessibility, including the two-system condition where applicable. Chromium emulation cannot demonstrate assistive technology operation on iOS and Android. |
| §§35ד, 35ה, 35ו | For recorded video check the producer or commissioner, public authority status and average turnover condition above NIS 5 million. Provide applicable captions and an alternative for essential service information unavailable elsewhere. Review any conference or broadcast exceptions individually. Publish a prominent statement and report channel. Preserve evidence of any future exemption and alternative without relying on one today. |
| [SI 5568 Part 1](https://www.sii.org.il/media/10rhlzqu/si-5568-1-september-2023-1.docx) | National modifications to WCAG 2.0 set 1.2.1–1.2.3 at AA and 1.2.4–1.2.5 at AAA. Check sound-only and video-only alternatives, captions, descriptions and full alternatives per applicable medium. Section headings 2.4.10 move to AA. Check hierarchy on every structured screen, including interactive forms. 3.1.2 is excluded here and retained in the additional WCAG 2.2 AA target below. National notes in Annex D are informative. The additional target also retains live captions and prerecorded audio description at AA. |
| [SI 5568 Part 2](https://www.sii.org.il/media/fn1nrxxz/si-5568-2-september-2023-1.docx) normative Annex D and [technical clarification](https://www.sii.org.il/media/1tkkm1xb/sii-5568-02-techniques.pdf) | For downloadable documents check 1.1.1 text alternatives, 1.3.1 semantic headings, list structure and table headers identified for each cell, 1.3.2 reading sequence, 1.3.3 instructions independent of sensory properties, 1.4.1 color, 1.4.3 contrast, 1.4.5 real text, 2.4.2 meaningful document name, 2.4.4 link purpose and 2.4.6 headings and labels. The September 2023 file supersedes reliance on the older linked copy above. Interactive forms fall under Part 1. Test generated workbooks with assistive technology in the intended reader before signoff. |
| Both [Part 1](https://www.sii.org.il/he/lobby/standardization/standard-page?id=6751) and [Part 2](https://www.sii.org.il/he/lobby/standardization/standard-page?id=6753) listings | Each returned 28 September 2023, zero amendment sheets and no correction date. Verify again before release. |

Source SHA-256 fingerprints in reading order

* Law `60e945862f9feeccd36c16585bdee194d07e755d31d250d0c70f49d79c7fcb40`
* Regulations `53dd41d2ea568d19e1911b9577b002e3f4d8a14d99a3f29e6dc84ca219d6b355`
* Part 1 `b9d3dc82dce39cfecc5813f752a5c6a91f23953a0d07384d676f79a372151bd2`
* Part 2 `625be179aaf3aeb5fbb7f5efb44ff9f739321355cd021d77361271a7249ffcdd`
* Clarification `c9c136291c1239df8c59083705aaea8bcec4b7fff99cd73a93192da3f0556a6a`

## 17 December execution

[Current interaction evidence and outstanding manual checks](manual-accessibility.md) cover 108 scans of public, signed and transient states, keyboard invitation recovery and an independent rendered contrast check. [Workbook evidence](independent-results.md#recovery-boundary-and-downloadable-reports-17-december-2026) includes typed reads and programmatic table headers. The signed service now links to the statement, and the preview has an expandable reading alternative. The following older results describe prior versions.

## Earlier test method and review

At b3ef0be the desktop run passed 20 public cases and both authenticated suites across 27 route/states. The entire browser run had one real GCS failure. Checks covered 12 public paths, 17 coach page/state visits plus the invitation dialog and nine trainee visits. Route lists and assertions are in [public tests](../../../tests/e2e/a11y.spec.ts) and signed tests (candidate source `tests/e2e/signed-accessibility.spec.ts`). Eight widths are 320, 375, 390, 430, 768, 1024, 1440 and 1920 CSS px. The public width loop initially included only home and login. Redirections during unauthenticated checks may change the page under test. Callback and email verification transitions, loading, denial, modal, offline, confirmation and error combinations need explicit state coverage.

The b61a204 rerun found an intermittent 4.29:1 contrast result on .lp-chat__in during delayed opacity animation. Reproduced by pausing entry motion. The independent sizing test passed seven public paths with a 320 by 256 viewport and doubled computed font sizes at 1280 by 800. These simulate available width and text scaling. They do not reproduce native browser magnification, OS scaling or a human readability assessment. Automated axe results marked incomplete include color contrast and aria-hidden-focus in the invitation dialog. Keyboard tests assert initial focus, containment, Escape and focus restoration. No NVDA, VoiceOver, TalkBack or human manual session was conducted. Outstanding manual steps include Hebrew speech and mixed direction, error and save announcements, focus visibility under sticky controls, charts, calendars, timers, touch, document reading order and video alternatives.

Entry animation no longer fades readable text after 500050c. At 6ef9643 [account checks](runs/account-widths.json) covered 13 states including invalid login, expired registration, closed registration, welcome, service pending, code entry and both account roles. All 104 width observations were RTL without measured overflow. The 26 axe checks returned no violations and left contrast for human review. These results precede the new calendar and inbox controls.

## Additional WCAG 2.2 A and AA target

[Normative W3C criteria](https://www.w3.org/TR/WCAG22/). PARTIAL denotes a related automated check or targeted interaction with remaining review. NOT_TESTED means direct acceptance or applicability has yet to be established. Removed 4.1.1 is excluded from this 2.2 matrix. Earlier or local standards must be checked separately.

| SC | Level | Criterion | Result | Remaining review |
|---|---|---|---|---|
| 1.1.1 | A | Non-text Content | PARTIAL | Meaningful Hebrew alternatives for exercise images, charts, photos and icons |
| 1.2.1 | A | Audio-only and Video-only (Prerecorded) | NOT_TESTED | Inventory uploads and supply equivalent alternatives |
| 1.2.2 | A | Captions (Prerecorded) | NOT_TESTED | Check speech, cues and caption synchronization |
| 1.2.3 | A | Audio Description or Media Alternative (Prerecorded) | NOT_TESTED | Describe visual instruction |
| 1.2.4 | AA | Captions (Live) | NOT_TESTED | Determine applicability to live services |
| 1.2.5 | AA | Audio Description (Prerecorded) | NOT_TESTED | Check demonstrations and descriptions |
| 1.3.1 | A | Info and Relationships | PARTIAL | Screen reader table, group and error associations |
| 1.3.2 | A | Meaningful Sequence | PARTIAL | Hebrew order, mixed numbers and visual reordering |
| 1.3.3 | A | Sensory Characteristics | NOT_TESTED | Audit all instructions for visual-only cues |
| 1.3.4 | AA | Orientation | NOT_TESTED | Both phone orientations in each task |
| 1.3.5 | AA | Identify Input Purpose | PARTIAL | Verify autocomplete purpose for all personal fields |
| 1.4.1 | A | Use of Color | PARTIAL | Status chips, pain flags and charts without color |
| 1.4.2 | A | Audio Control | NOT_TESTED | Autoplay and stop controls for all media |
| 1.4.3 | AA | Contrast (Minimum) | PARTIAL | Resolve incomplete and animated states with computed colors |
| 1.4.4 | AA | Resize Text | PARTIAL | Test real 200 percent text enlargement across flows |
| 1.4.5 | AA | Images of Text | NOT_TESTED | Review source media and labels |
| 1.4.10 | AA | Reflow | PARTIAL | 400 percent browser zoom and two-dimensional exceptions |
| 1.4.11 | AA | Non-text Contrast | NOT_TESTED | Measure controls, outlines and charts |
| 1.4.12 | AA | Text Spacing | PARTIAL | Review Hebrew content under actual user spacing overrides |
| 1.4.13 | AA | Content on Hover or Focus | NOT_TESTED | Dismiss, persist and hover popovers |
| 2.1.1 | A | Keyboard | PARTIAL | Complete all critical workflows by keyboard |
| 2.1.2 | A | No Keyboard Trap | PARTIAL | Test all dialogs, menus and video controls |
| 2.1.4 | A | Character Key Shortcuts | NOT_TESTED | Inventory and disable single-key shortcuts |
| 2.2.1 | A | Timing Adjustable | NOT_TESTED | Session expiry, OTP and rest timer handling |
| 2.2.2 | A | Pause, Stop, Hide | PARTIAL | Verify motion controls and refresh behavior |
| 2.3.1 | A | Three Flashes or Below Threshold | NOT_TESTED | Review videos and animations |
| 2.4.1 | A | Bypass Blocks | PARTIAL | Confirm skip target with assistive technology |
| 2.4.2 | A | Page Titled | PARTIAL | Distinctive titles for deep links |
| 2.4.3 | A | Focus Order | PARTIAL | Traverse every step, overlays and back navigation |
| 2.4.4 | A | Link Purpose (In Context) | PARTIAL | Repeated links and icon-only controls |
| 2.4.5 | AA | Multiple Ways | NOT_TESTED | Check navigation alternatives and process exceptions |
| 2.4.6 | AA | Headings and Labels | PARTIAL | Human review for descriptive labels |
| 2.4.7 | AA | Focus Visible | PARTIAL | Inspect focus indicator in all themes |
| 2.4.11 | AA | Focus Not Obscured (Minimum) | NOT_TESTED | Walk sticky bars, dialogs and software keyboard |
| 2.5.1 | A | Pointer Gestures | NOT_TESTED | Alternatives to path and multipoint input |
| 2.5.2 | A | Pointer Cancellation | NOT_TESTED | Cancel press before release |
| 2.5.3 | A | Label in Name | PARTIAL | Voice control with Hebrew accessible names |
| 2.5.4 | A | Motion Actuation | NOT_TESTED | Inventory and test motion controls |
| 2.5.7 | AA | Dragging Movements | NOT_TESTED | Single-pointer alternatives for reorder and scheduling |
| 2.5.8 | AA | Target Size (Minimum) | PARTIAL | Check adjacent targets and spacing exceptions |
| 3.1.1 | A | Language of Page | PARTIAL | Verify document language on dynamic destinations |
| 3.1.2 | AA | Language of Parts | NOT_TESTED | Mark English phrases where applicable |
| 3.2.1 | A | On Focus | PARTIAL | Confirm no unexpected navigation on focus |
| 3.2.2 | A | On Input | PARTIAL | Review changes caused by filters and field selections |
| 3.2.3 | AA | Consistent Navigation | NOT_TESTED | Compare roles across desktop and mobile |
| 3.2.4 | AA | Consistent Identification | NOT_TESTED | Compare repeated controls across tasks |
| 3.2.6 | A | Consistent Help | NOT_TESTED | Check relative ordering of help channels |
| 3.3.1 | A | Error Identification | PARTIAL | Verify announced field errors after submit |
| 3.3.2 | A | Labels or Instructions | PARTIAL | Required units, examples and prerequisites |
| 3.3.3 | AA | Error Suggestion | PARTIAL | Corrective steps and retained input |
| 3.3.4 | AA | Error Prevention (Legal, Financial, Data) | PARTIAL | Review, reversal and confirmation across sensitive writes |
| 3.3.7 | A | Redundant Entry | NOT_TESTED | Repeat onboarding and plan changes |
| 3.3.8 | AA | Accessible Authentication (Minimum) | PARTIAL | Password manager, paste and cognitive alternatives |
| 4.1.2 | A | Name, Role, Value | PARTIAL | Inspect custom pickers, modals and dynamic states |
| 4.1.3 | AA | Status Messages | PARTIAL | Listen to save, failure, network and conflict announcements |
