import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { NestExpressApplication } from "@nestjs/platform-express";
import { config as loadEnv } from "dotenv";
import type { NextFunction, Request, Response } from "express";
import { join } from "path";
import { startHangWatch, trackCall } from "./ops/hang-log";

loadEnv({ path: join(__dirname, "..", ".env") });
import helmet from "helmet";
import { AppModule } from "./app.module";
import { corsOrigins, jwtSecret, assertRequiredSecrets } from "./auth/secrets";
import { CSRF_HEADER } from "./security/http-guard";
import { pingRateLimitStore, trustProxyEnabled } from "./security/rate-limit";
import { validationPipeOptions } from "./i18n/validation-fields";

async function bootstrap() {
    assertRequiredSecrets();
    jwtSecret();
    await pingRateLimitStore();
    const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
    if (trustProxyEnabled()) {
        app.set("trust proxy", 1);
    }

    app.use((req: Request, res: Response, next: NextFunction) => {
        const pathOnly = String(req.originalUrl || req.url || "/").split("?")[0].slice(0, 100);
        const end = trackCall("http", `${req.method || "GET"} ${pathOnly}`);
        res.on("finish", end);
        res.on("close", end);
        next();
    });
    startHangWatch();

    app.use(
        helmet({
            contentSecurityPolicy: {
                useDefaults: false,
                directives: {
                    defaultSrc: ["'none'"],
                    frameAncestors: ["'none'"],
                    baseUri: ["'none'"],
                    formAction: ["'none'"],
                },
            },
            crossOriginEmbedderPolicy: false,
            hsts:
                process.env.NODE_ENV === "production"
                    ? { maxAge: 15552000, includeSubDomains: true }
                    : false,
        }),
    );

    app.useGlobalPipes(
        new ValidationPipe(validationPipeOptions),
    );

    app.enableCors({
        origin: process.env.NODE_ENV === "production" ? corsOrigins() : true,
        methods: "GET,HEAD,POST,PUT,PATCH,DELETE,OPTIONS",
        allowedHeaders: [
            "Content-Type",
            "Authorization",
            "Accept",
            "X-Locale",
            "Accept-Language",
            CSRF_HEADER,
            "stripe-signature",
        ],
        credentials: true,
    });

    await app.listen(Number(process.env.PORT ?? 3200), "0.0.0.0");
}
bootstrap();
