import { Global, Module } from '@nestjs/common';
import { ResourcePolicyService } from './resource-policy.service';

@Global()
@Module({
  providers: [ResourcePolicyService],
  exports: [ResourcePolicyService],
})
export class AccessControlModule {}
