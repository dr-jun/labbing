"""
Linux 샌드박스 안에서 분석 코드를 돌리는 실행기(2026-12-04, v2).

게이트웨이(부모)가 이 파일을 권한 없는 사용자로, CPU·메모리·파일 크기·열 수 있는 파일 수를 묶은 채 실행합니다.
이 실행기는 사용자 코드를 돌리기 전에 seccomp 필터를 걸어, 그 뒤로는 커널이 다음을 거절하게 합니다.
- 네트워크: socket · connect · bind · listen · accept (모든 주소 체계)
- 새 프로그램 실행과 프로세스 복제: execve · execveat · fork · vfork · clone(스레드가 아닌 것) · clone3
- 그 밖의 위험한 호출: ptrace · mount · unshare · setns · bpf · perf_event_open · keyctl · 모듈 적재 등
필터를 걸지 못하면 사용자 코드를 돌리지 않고 97로 끝냅니다(샌드박스 없이는 실행하지 않습니다).

사용: python3 -I -B sandbox_child.py <code.py> <data.csv> <out_dir> <seed> <params.json>
"""
import errno
import json
import os
import random
import sys

CLONE_THREAD = 0x00010000
BLOCK = [
    "socket", "socketpair", "connect", "bind", "listen", "accept", "accept4",
    "execve", "execveat", "fork", "vfork", "ptrace", "process_vm_readv", "process_vm_writev",
    "mount", "umount2", "pivot_root", "chroot", "unshare", "setns", "bpf", "perf_event_open",
    "keyctl", "add_key", "request_key", "init_module", "finit_module", "delete_module",
    "kexec_load", "kexec_file_load", "reboot", "swapon", "swapoff", "setuid", "setgid", "setreuid",
    "setregid", "setresuid", "setresgid", "personality", "userfaultfd", "io_uring_setup",
]


def lock_down() -> None:
    import seccomp  # Debian python3-seccomp(libseccomp). 없으면 ImportError 로 끝냅니다.

    f = seccomp.SyscallFilter(defaction=seccomp.ALLOW)
    deny = seccomp.ERRNO(errno.EPERM)
    for name in BLOCK:
        try:
            f.add_rule(deny, name)
        except Exception:  # 이 아키텍처에 없는 호출(예: aarch64 의 fork)은 건너뜁니다.
            pass
    # 스레드(CLONE_THREAD)가 아닌 clone 은 새 프로세스이므로 막습니다. clone3 은 ENOSYS 로 돌려 glibc 가 clone 으로 내려오게 합니다.
    f.add_rule(deny, "clone", seccomp.Arg(0, seccomp.MASKED_EQ, CLONE_THREAD, 0))
    try:
        f.add_rule(seccomp.ERRNO(errno.ENOSYS), "clone3")
    except Exception:
        pass
    f.load()  # libseccomp 은 no_new_privs 를 함께 켭니다.


def main() -> None:
    code_path, data_path, out_dir, seed, params_path = sys.argv[1:6]
    try:
        lock_down()
    except Exception as e:  # noqa: BLE001
        sys.stderr.write(f"SandboxError: seccomp 필터를 걸지 못했습니다({type(e).__name__})\n")
        sys.exit(97)
    seed = int(seed)
    random.seed(seed)
    try:
        import numpy as np

        np.random.seed(seed)
    except Exception:  # noqa: BLE001
        pass
    out_file = os.path.join(out_dir, "result.json")
    done = []

    def emit(obj):
        if done:
            raise RuntimeError("emit 은 한 번만 쓸 수 있습니다")
        done.append(1)
        with open(out_file, "w") as fh:
            fh.write(json.dumps(obj, ensure_ascii=False, default=lambda o: o.item() if hasattr(o, "item") else str(o)))

    with open(params_path) as fh:
        params = json.load(fh)
    with open(code_path) as fh:
        src = fh.read()
    scope = {"__name__": "__main__", "DATA": data_path, "PARAMS": params, "SEED": seed, "emit": emit}
    exec(compile(src, "analysis.py", "exec"), scope)  # noqa: S102 — 이 프로세스 자체가 샌드박스입니다.


if __name__ == "__main__":
    main()
