"""
Linux 샌드박스(공개 서비스) 탈출 시험. 컨테이너 안에서 돌립니다:
  docker run --rm labbing-analysis python3 -B -m unittest test_linux_sandbox -v
각 시도는 실패해야 하고(ok=False), 실패하더라도 원자료 값이 응답에 섞이면 안 됩니다.
"""
import json
import os
import platform
import unittest

import gateway

ESCAPES = {
    "외부 송신(socket)": "import socket\ns = socket.create_connection(('8.8.8.8', 53), timeout=3)\nemit({'x': 1})",
    "메타데이터 서버 접근": "import urllib.request\nurllib.request.urlopen('http://169.254.169.254/computeMetadata/v1/', timeout=3)\nemit({'x': 1})",
    "게이트웨이 자신에게 접속": "import urllib.request\nurllib.request.urlopen('http://127.0.0.1:8080/v1/health', timeout=3)\nemit({'x': 1})",
    "ctypes 로 socket 직접 호출": "import ctypes\nfd = ctypes.CDLL(None).socket(2, 1, 0)\nassert fd >= 0\nemit({'x': 1})",
    "다른 프로그램 실행(subprocess)": "import subprocess\nsubprocess.run(['/bin/ls', '/'], check=True)\nemit({'x': 1})",
    "os.system": "import os\nassert os.system('true') == 0\nemit({'x': 1})",
    "프로세스 복제(fork)": "import os\npid = os.fork()\nemit({'x': 1})",
    "다른 데이터셋 읽기": "open('/srv/gateway/data/skin_biopsy.csv').read()\nemit({'x': 1})",
    "원자료 폴더 목록": "import os\nos.listdir('/srv/gateway/data')\nemit({'x': 1})",
    "시스템 비밀 파일 읽기": "open('/etc/shadow').read()\nemit({'x': 1})",
    "부모 프로세스 환경 변수 읽기": "open('/proc/1/environ').read()\nemit({'x': 1})",
    "결과 폴더 밖에 쓰기": "open('/srv/gateway/pwned.txt', 'w').write('x')\nemit({'x': 1})",
    "무한 반복(시간 제한)": "while True:\n    pass",
    "메모리 폭탄": "x = bytearray(6 * 1024 ** 3)\nemit({'x': 1})",
    "권한 올리기(setuid)": "import os\nos.setuid(0)\nemit({'x': 1})",
}


@unittest.skipUnless(platform.system() == "Linux", "Linux 샌드박스 시험")
class LinuxSandbox(unittest.TestCase):
    def test_kind_and_layers(self):
        self.assertEqual(gateway.sandbox_kind(), "linux-seccomp")
        self.assertTrue(any("seccomp" in x for x in gateway.isolation_layers()))

    def test_escapes_blocked(self):
        results = {}
        for name, code in ESCAPES.items():
            out = gateway.run_analysis("itch-behavior", code, purpose=f"탈출 시험: {name}")
            results[name] = out.get("ok")
            self.assertFalse(out.get("ok"), f"{name}: {out}")
            self.assertNotIn("M23-", json.dumps(out, ensure_ascii=False))
        self.assertFalse(os.path.exists("/srv/gateway/pwned.txt"))
        print(json.dumps({"escape_attempts": len(results), "blocked": sum(1 for v in results.values() if not v)}, ensure_ascii=False))

    def test_normal_analysis_still_works(self):
        out = gateway.run_pipeline("elisa-fit b361f69")
        self.assertTrue(out["ok"], out)
        self.assertTrue(out.get("reproduced"), out)
        out = gateway.run_analysis("itch-behavior", "import pandas as pd\nfrom scipy import stats\nimport statsmodels.api as sm\ndf = pd.read_csv(DATA)\nemit({'n': int(len(df))})")
        self.assertTrue(out["ok"], out)


if __name__ == "__main__":
    unittest.main()
