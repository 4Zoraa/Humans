import { Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';

// Precomputed Argon2id hash used only to equalize timing for unknown usernames.
const DUMMY_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$XTbMuTSiKHy8CjTIASESMA$3q1QcCCZpckpkbhesNDuiJZvs8m+GTMcf5VHhELTxco';

@Injectable()
export class PasswordService {
  async hash(password: string): Promise<string> {
    return argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });
  }

  async verify(hash: string, password: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, password);
    } catch {
      return false;
    }
  }

  async verifyDummy(password: string): Promise<void> {
    await this.verify(DUMMY_HASH, password);
  }
}
