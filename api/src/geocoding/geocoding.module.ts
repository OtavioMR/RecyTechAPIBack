import { Module } from '@nestjs/common';
import { GeocodingRateLimitGuard } from './geocoding-rate-limit.guard';
import { GeocodingController } from './geocoding.controller';
import { GeocodingService } from './geocoding.service';
import { UpstreamClient } from './upstream.client';

@Module({
  controllers: [GeocodingController],
  providers: [GeocodingService, UpstreamClient, GeocodingRateLimitGuard],
})
export class GeocodingModule {}
