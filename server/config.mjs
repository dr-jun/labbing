import { readFileSync } from 'node:fs';
// Read only supported settings. Never copy or log credential values.
// FLYLABS_ENV_FILE takes one file; FLYLABS_ENV_FILES takes a comma-separated list (for keys kept in separate projects).
export function loadProviderSettings(files=[process.env.FLYLABS_ENV_FILE,...String(process.env.FLYLABS_ENV_FILES||'').split(',')]) {
  const aliases={'TYPESAFE-AI-API-KEY':'JEV_API_KEY','TYPESAFE_API_KEY':'JEV_API_KEY','JEV_API_KEY':'JEV_API_KEY','JEV_MODEL':'JEV_MODEL','ANTHROPIC_API_KEY':'ANTHROPIC_API_KEY','CLAUDE_MODEL':'CLAUDE_MODEL','ANALYSIS_GATEWAY_URL':'ANALYSIS_GATEWAY_URL','ANALYSIS_GATEWAY_TOKEN':'ANALYSIS_GATEWAY_TOKEN'};
  for(const file of [files].flat().map(f=>String(f||'').trim()).filter(Boolean)){
    for(const line of readFileSync(file,'utf8').split(/\r?\n/)){
      const match=line.match(/^\s*(?:export\s+)?([\w-]+)\s*=\s*(.*?)\s*$/);
      if(!match||!aliases[match[1]])continue;
      const name=aliases[match[1]],value=match[2].replace(/^(['"])(.*)\1$/,'$2');
      if(!process.env[name]&&value)process.env[name]=value;
    }
  }
}
loadProviderSettings();
export const VERSION='0.24.0';
// 공개 데모 모드: 가입 없이 둘러보기, 체험 자리 상한, AI 호출 하루 상한이 켜지고 예시 과제가 가상 주제로 바뀝니다.
export const PUBLIC=process.env.LABBING_PUBLIC==='1';
