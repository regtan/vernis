import { z } from "zod";

// zodは高速化のためにnew Functionを試し、CSP違反として記録される。
// スキーマを作る前に止める必要があるため、main.tsxで最初に読み込む。
z.config({ jitless: true });
