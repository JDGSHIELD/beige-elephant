/* eslint-disable */
  /**
   * Generated `api` utility.
   *
   * THIS CODE IS AUTOMATICALLY GENERATED.
   *
   * To regenerate, run `npx convex dev`.
   * @module
   */
  
  import type { ApiFromModules, FilterApi, FunctionReference } from "convex/server";
  import type * as demo from "../demo.js";
import type * as dev from "../dev.js";
import type * as email from "../email.js";
import type * as gifts from "../gifts.js";
import type * as groups from "../groups.js";
import type * as interview from "../interview.js";
import type * as lib_ai from "../lib/ai.js";
import type * as lib_emails from "../lib/emails.js";
import type * as lib_match from "../lib/match.js";
import type * as lib_organizerEmails from "../lib/organizerEmails.js";
import type * as lib_prompts from "../lib/prompts.js";
import type * as lib_sampleProfiles from "../lib/sampleProfiles.js";
import type * as lib_tokens from "../lib/tokens.js";
import type * as members from "../members.js";
import type * as voice from "../voice.js";

  /**
   * A utility for referencing Convex functions in your app's API.
   *
   * Usage:
   * ```js
   * const myFunctionReference = api.myModule.myFunction;
   * ```
   */
  declare const fullApi: ApiFromModules<{
    "demo": typeof demo,
"dev": typeof dev,
"email": typeof email,
"gifts": typeof gifts,
"groups": typeof groups,
"interview": typeof interview,
"lib/ai": typeof lib_ai,
"lib/emails": typeof lib_emails,
"lib/match": typeof lib_match,
"lib/organizerEmails": typeof lib_organizerEmails,
"lib/prompts": typeof lib_prompts,
"lib/sampleProfiles": typeof lib_sampleProfiles,
"lib/tokens": typeof lib_tokens,
"members": typeof members,
"voice": typeof voice,
  }>;
  export declare const api: FilterApi<typeof fullApi, FunctionReference<any, "public">>;
  export declare const internal: FilterApi<typeof fullApi, FunctionReference<any, "internal">>;
  