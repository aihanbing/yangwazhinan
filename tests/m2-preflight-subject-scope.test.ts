import { InMemorySubjectScopedReference } from "@yangwa/m2-preflight-contracts";
import { subjectScopedRepositoryConformance } from "./support/subject-scoped-conformance.js";

subjectScopedRepositoryConformance(
  "in-memory synthetic reference",
  () => new InMemorySubjectScopedReference(),
);
