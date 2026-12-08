import { Injectable, OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { trackCall } from '../ops/hang-log';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
    constructor() {
        super();
        this.$use(async (params: Prisma.MiddlewareParams, next) => {
            const end = trackCall('db', `${params.model || 'sql'}.${params.action}`);
            try {
                return await next(params);
            } finally {
                end();
            }
        });
    }

    async onModuleInit() {
        await this.$connect();
    }
}
