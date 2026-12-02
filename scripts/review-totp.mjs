#!/usr/bin/env node
// Prints the current TOTP code for the SYNTHETIC local owner account (step-up review).
import { readFileSync } from "node:fs";
import { totp } from "./review-seed-totp.mjs";
const c = JSON.parse(readFileSync(".review-credentials.local.json", "utf8"));
console.log(totp(c.accounts.owner.totp_secret));
