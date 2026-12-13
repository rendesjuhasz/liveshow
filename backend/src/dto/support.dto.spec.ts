import { ArgumentMetadata, ArgumentsHost, BadRequestException, ValidationPipe } from "@nestjs/common";
import { SupportDto } from "./bodies";
import { I18nExceptionFilter } from "../i18n/i18n.exception.filter";
import { validationPipeOptions } from "../i18n/validation-fields";
import type { I18nService } from "../i18n/i18n.service";

const pipe = new ValidationPipe(validationPipeOptions);
const meta: ArgumentMetadata = { type: "body", metatype: SupportDto };

function shown(exception: unknown, locale: string) {
    const filter = new I18nExceptionFilter({
        resolveLocale: () => locale,
    } as I18nService);
    let body: { message?: string | string[]; fields?: Record<string, string> } | undefined;
    const host = {
        switchToHttp: () => ({
            getRequest: () => ({ query: { lang: locale }, headers: {} }),
            getResponse: () => ({
                status() {
                    return this;
                },
                json(payload: { message?: string | string[]; fields?: Record<string, string> }) {
                    body = payload;
                },
            }),
        }),
    } as unknown as ArgumentsHost;
    filter.catch(exception, host);
    return body;
}

async function reject(body: unknown) {
    try {
        await pipe.transform(body, meta);
    } catch (err) {
        expect(err).toBeInstanceOf(BadRequestException);
        return err as BadRequestException;
    }
    throw new Error("expected ValidationPipe to reject the body");
}

describe("SupportDto ticket validation copy", () => {
    it("translates a ticket count above 20", async () => {
        const err = await reject({ kind: "support", tickets: 21 });
        const body = shown(err, "hu");
        expect(body?.fields?.tickets).toBe("A támogatás legfeljebb 20 jegy lehet.");
        expect(body?.message).toEqual(["A támogatás legfeljebb 20 jegy lehet."]);
        expect(shown(err, "en")?.fields?.tickets).toBe("Support can be at most 20 tickets.");
        expect(shown(err, "de")?.fields?.tickets).toBe(
            "Die Unterstützung kann höchstens 20 Tickets umfassen.",
        );
        expect(shown(err, "it")?.fields?.tickets).toBe(
            "Il supporto può essere di al massimo 20 biglietti.",
        );
        expect(shown(err, "es")?.fields?.tickets).toBe(
            "El apoyo puede ser de 20 tickets como máximo.",
        );
        expect(shown(err, "fr")?.fields?.tickets).toBe(
            "Le soutien peut compter au maximum 20 tickets.",
        );
    });

    it("translates a ticket count below 1", async () => {
        const err = await reject({ kind: "support", tickets: 0 });
        expect(shown(err, "hu")?.fields?.tickets).toBe("A támogatás legalább 1 jegy.");
        expect(shown(err, "en")?.fields?.tickets).toBe("Support needs at least 1 ticket.");
    });

    it("translates a non-integer ticket count", async () => {
        const err = await reject({ kind: "support", tickets: 1.5 });
        expect(shown(err, "hu")?.fields?.tickets).toBe("Érvénytelen szám.");
    });

    it("keeps 20 tickets valid", async () => {
        const parsed = await pipe.transform({ kind: "support", tickets: 20 }, meta);
        expect(parsed.tickets).toBe(20);
    });

    it("translates a missing feedback kind from the service message key", () => {
        const err = new BadRequestException("support.kindInvalid");
        expect(shown(err, "hu")?.message).toBe("Érvénytelen visszajelzés típus.");
        expect(shown(err, "en")?.message).toBe("Invalid feedback type.");
        expect(shown(err, "de")?.message).toBe("Ungültige Rückmeldungsart.");
        expect(shown(err, "fr")?.message).toBe("Type de retour invalide.");
    });
});
