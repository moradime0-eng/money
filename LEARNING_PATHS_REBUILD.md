# Homayoon Academy Learning Paths rebuild

**Status:** implementation and automated verification in progress; database-backed deployment/E2E acceptance remains outstanding.

## Audit and scope

The existing feature was built around `LearningPath.stages[].courses[]`: the student page rendered a stage timeline and the admin screen edited stages and linked courses. The platform already had a `Course` model, course `Enrollment` completion records, and learning-path enrollments, so this rebuild keeps those systems and adds graph/version semantics inside the existing Learning Path feature. No parallel course, authentication, or completion system was introduced.

The implementation is intentionally Learning-Path focused. Existing timeline rendering and legacy stage/course CRUD routes remain available. Course completion continues to come from the platform's existing `Enrollment` records (`isCompleted` and not refunded).

## Architecture and data

- `LearningPath.stages[].courses[]` remains the embedded-node storage location for compatibility. Each node adds a stable `nodeKey`, `nodeType`, required and optional prerequisite key arrays, coordinates, completion metadata, and external resources. The legacy single `course` field remains, with `relatedCourses` supporting additional course associations.
- Stages may carry `branchKey` and `branchTitle`. A graph may have multiple independent entry nodes; a single connected component is not required, which preserves legacy linear/parallel course lists.
- `LearningPath.revision` is the edit concurrency token. `publishedVersion` and `publishedSnapshot` separate the current public graph from the mutable draft.
- `LearningPathVersion` stores immutable publication snapshots and audit metadata. Rollback creates a **new** publication from the selected historical snapshot instead of rewriting history.
- `LearningPathEnrollment.learningPathVersion` pins an enrollment to the publication it accepted. `nodeProgress` and `completedCourses` are display/cache fields; course completions are always re-derived from the existing course `Enrollment` collection.
- Legacy published paths are seeded with a current snapshot/history row the first time an admin edit, legacy stage mutation, cover update, publish, or rollback passes through the version-aware controller. Existing unversioned enrollments are pinned to that baseline after the mutation succeeds.

## Admin authoring UX

The existing builder is retained and extended with an SVG graph canvas and inspector. It supports creating nodes and stages/branches, assigning real platform courses, editing node metadata, adding required or optional connections, moving nodes, multi-selection/deletion, undo/redo (up to 50 graph snapshots), auto-layout, search, pan/zoom/fit, and a draft preview. Version history and rollback are available for saved paths.

Draft saves remain separate from publication. Autosave is debounced, save/publish responses do not overwrite edits made while a request is in flight, and revision mismatches are surfaced as conflicts. Publishing validates the server-side draft first. Navigation away from an unsaved draft attempts a save; browser unload warns while saving/dirty. Graph nodes can be selected with pointer or keyboard, and Delete removes selected nodes outside text inputs.

## Student rendering and progress rules

- The new interactive roadmap is additive: it appears alongside/above the existing timeline rather than replacing it.
- Search, branch filtering, dependency highlighting, pan/zoom/reset, status legend, node details, related courses, objectives, assignments, completion criteria, and HTTP(S) resources are displayed from saved path/course data.
- Node selection is read-only. Starting an available node persists `IN_PROGRESS`; clicking/selecting never marks it complete. Locked nodes cannot be started through the Learning Path API/UI.
- A linked node is completed only when every required linked course has a non-refunded completed `Enrollment` **and** all mandatory prerequisites are complete. Out-of-order course completions do not advance the graph until prerequisites are satisfied. `optionalPrerequisites` render as edges but do not block.
- Course completion synchronization recalculates only Learning Paths containing the completed course, batch-loads pinned snapshots and completion records for affected paths, then updates per-student caches/certificates.
- Titles and authored content use automatic direction detection for Arabic/Persian versus Latin text. The builder/student shell remains Persian RTL because the repository has no app-wide locale switch or translation service; English UI copy is not yet localized.

## Graph and publish validation

The server sanitizes/whitelists path and node fields and enforces stable unique node keys, supported node types, bounded positions, valid/non-self/non-duplicate prerequisite references, acyclic dependencies, valid branch labels, safe external-resource schemes, and real course references. A published path also requires path metadata, at least one required node, published linked courses, and a required completion source for each required node and every node used as a mandatory prerequisite. A course cannot be assigned to multiple independent nodes or duplicated within the same node.

## API surface

All routes are under `/api/v1/learning-paths`. Existing routes are preserved; the graph/version-related flows are:

| Method and route | Access | Purpose |
| --- | --- | --- |
| `POST /` | authenticated admin | Create a sanitized draft. |
| `PUT /:id` | authenticated admin | Save draft fields/graph with an optional expected `revision`; Mongoose optimistic concurrency remains a second line of defense. |
| `GET /:id/validate` | authenticated admin | Run complete publication validation and return issues plus revision. |
| `PATCH /:id/publish` | authenticated admin | Validate and publish a new immutable snapshot; accepts expected revision/release notes. |
| `GET /:id/versions` | authenticated admin | List publication history. |
| `POST /:id/versions/:version/rollback` | authenticated admin | Restore a historical snapshot as a new publication; accepts expected revision. |
| `GET /:slug` | optional auth | Return public published content; enrolled students receive their pinned snapshot. |
| `POST /:id/enroll` | authenticated student | Enroll only in a published path and pin the current version. |
| `GET /:id/progress` | authenticated student | Return only that user's calculated progress; non-enrolled users receive no progress state. |
| `POST /:id/nodes/:nodeKey/start` | authenticated student | Check enrollment and required prerequisites, then persist `IN_PROGRESS`. |
| `PATCH /:id/progress` | authenticated student | Compatibility endpoint; verifies the course is truly completed and belongs to this enrollment's pinned path version before syncing. |
| `GET /my` | authenticated student | Return the user's path enrollments and their pinned snapshot metadata. |
| `GET /available-courses` | authenticated admin | Search published platform courses for the builder. |

Legacy stage/course routes remain protected and are snapshot-aware for published paths.

## Security and tenancy notes

Admin APIs are behind `authenticate` + `adminOnly`; student APIs are authenticated and key progress/enrollment lookups by the requesting user. Draft writes are whitelisted, graph/course IDs are validated, client-supplied completion status is not accepted as proof, and prerequisite enforcement occurs on the server. Historical snapshot absence fails closed rather than silently showing a newer graph.

The repository currently disables its tenant resolution middleware and tenant query plugin (`resolveTenant` passes through and `tenantPlugin` is a no-op). This change retains optional tenant fields and existing environment-gated enrollment/version tenant values, but **does not claim full tenant isolation while the platform-wide tenant system is disabled**. Re-enabling multi-tenancy requires the repository's broader tenant middleware/query scoping to be restored and tested, not only Learning Paths.

## Performance and operational notes

- Public catalog responses select compact stage metadata; detailed course materialization uses batched `$in` lookups rather than a query per node.
- Progress reads batch course-completion lookup per path. Course-completion hooks batch affected paths' pinned snapshots and course records, and skip paths that do not contain the completed course.
- No production-scale performance benchmark has been run. Large graphs, course-change effects on pinned paths, and certificate side-effects still need staging verification.
- Mongoose manages the new model indexes through the existing model initialization convention. Backups and a production rollout plan are still required before deployment.

## Verification and remaining work

Latest workspace verification:

- `backend: npm run build` — passed.
- Backend Learning Path graph/progress suites — 2 suites, 11 tests passed.
- `frontend: npm run build -- --configuration development` — passed. Existing unrelated Angular template diagnostics remain; production build/font inlining still depends on an external Google Fonts fetch.
- Full Angular suite in headless Chromium — 163/163 passed. The suite logs a non-failing Leaflet “Map container not found” error from the existing footer test harness.
- `git diff --check` — passed.

Remaining acceptance work:

1. Run the database-backed backend suites and full end-to-end workflow against a real staging/test MongoDB: create/edit/save, validate/publish, historical rollback, enroll on version N, publish N+1, verify the existing learner remains on N, and verify course completion/prerequisite unlocks. MongoMemoryServer previously could not download MongoDB 7.0.24 because of a TLS connection reset, so this acceptance has not been completed.
2. Verify deployment-time indexes, legacy-path snapshot seeding, and pinned-version backfill on a representative database copy.
3. Test role/tenant behavior in the deployment's actual tenant configuration; the repository currently disables tenant resolution/scoping.
4. Add full English UI localization if an app-wide English locale is required (direction of English authored content is supported; translated UI labels are not).
5. Benchmark representative large roadmaps and review monitoring/certificate behavior during course refunds or course unpublishing.
