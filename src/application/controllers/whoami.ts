import type { ApplicationCommand } from "../command.js";
import { decodeAccessTokenClaims, describeAccount, type AuthenticatedAccount } from "../../lib/auth/identity.js";
import { config } from "../../lib/core/config.js";

export type WhoamiOutput = AuthenticatedAccount;

/**
 * Phase M — first reflex of any session: "who am I, which environment?".
 * Same answer as `npm run whoami`, exposed as a command so the MCP and the
 * future UI go through runCommand (D9) with the context token provider (D7).
 */
export const whoamiCommand: ApplicationCommand<void, WhoamiOutput> = {
    id: "operator.whoami",
    description: "Identify the authenticated account and tenant.",
    effect: "READ",
    help: {
        input: "none — the identity comes from the context token provider (D7: browser popup on first live call).",
        example: undefined,
    },
    async execute(_input, context): Promise<WhoamiOutput> {
        const token = await context.auth.tokenProvider.getToken(`${config.baseUrl}/.default`);
        return describeAccount(decodeAccessTokenClaims(token.token));
    },
};
