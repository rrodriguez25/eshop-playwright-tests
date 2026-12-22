# API Contract Testing

How the suite checks eShop's APIs against their OpenAPI documents. How API service classes are
written stays in [`playwright-conventions.md`](playwright-conventions.md) (§6).

```powershell
pnpm generate:api-types   # save eShop's OpenAPI documents to api/generated/ and generate types
pnpm test:contract        # the @api-contract specs only
```

## Every call is a contract check

- Every response is validated against the OpenAPI document of the API version called, inside the
  service and before anything reads it (`ContractValidator` in `api/contract.ts`). A mismatch
  throws a `ContractError`. Why: every API call in every test then checks the contract too, not
  only the contract specs.
- A refusal of a version that has no document of its own (no `api-version`, an unsupported
  version, or a version that lacks the operation) is checked against a document that has the
  operation and lists the refusal; the service method says which one
  (`CatalogApiService.callWithVersion` uses version 1.0). Why: the version asked for describes
  nothing, so the closest published contract is the one to hold the 400 to.
- Validate against the documents in `api/generated/`, never against a hand-written schema. Why:
  the suite tests the contract eShop publishes, so drift shows up as a failure.

## Reading loose documents strictly

- Generated documents are read stricter than they are written: a non-nullable property is
  required, and a number must be a JSON number. Why: generators often mark nothing required and
  allow numeric strings, so a document taken as-is passes broken responses.
- An error response documented without a body may carry a well-formed problem details body
  (`application/problem+json`, RFC 9457) whose `status` matches. Why: frameworks add that body on
  their own and leave it out of the documents they generate; it is a documentation gap, not a bug.

## Contract specs

- Each API has `tests/api/<api>-contract.api.spec.ts` next to its behaviour spec, tagged
  `@api-contract` and with its module (`{ tag: ['@catalog', '@api-contract'] }`). It covers each
  endpoint's documented success and error responses.
- Behaviour specs test what a call does; contract specs test what it is allowed to answer. A
  contract finding goes in the contract spec, even when a behaviour test found it.

## Exceptions

A response the validator doesn't check is an exception. Each one is as narrow as it can be, and
says why in the code that makes it:

- **An endpoint outside the document** (a health check the host adds to every service): the
  service method's comment says so.
- **A body under a media type that isn't JSON** (an item picture, `image/webp`): only the status
  and content type are checked. Its schema is a string of raw bytes, so there is nothing to
  validate; `isJsonMediaType` in `api/contract.ts` decides it.
- **An undocumented status, or an undocumented media type on a documented status, that is a
  logged bug** and would hide the behaviour a test is about (a refusal answered with a status the
  contract doesn't list, or with a body type it doesn't list for that status, such as Webhooks'
  validation refusal, `UNDOCUMENTED_VALIDATION_REFUSAL` in `api/webhooks-api-service.ts`):
  - only that status, or that status with that media type, only on the methods whose tests need
    it, behind a named constant that cites the bug;
  - one `@api-contract` test keeps the check on it, inside `knownBug`, so the fix is reported;
  - every test relying on the exception carries a `pending-bug-fix` annotation saying what to
    tighten once the bug is fixed;
  - the constant and the annotations are removed with the fix.

  Why: the behaviour stays tested while the bug is open, and nothing else is excused.

Never turn validation off for a whole call, or loosen what a document allows, to make a test
pass.
