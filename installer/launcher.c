// The macOS installer's executable (F161-14): it only starts Contents/Resources/installer.sh with the system's bash. An
// application that is only a script would start under Rosetta on Apple silicon (F161-ARC-04). Compiled for both
// architectures by scripts/installer-build.ts, never kept in the repository (SEC-161-25).
#include <libgen.h>
#include <limits.h>
#include <mach-o/dyld.h>
#include <stdint.h>
#include <stdio.h>
#include <unistd.h>

int main(void) {
  char self[PATH_MAX], script[PATH_MAX];
  uint32_t size = sizeof self;
  if (_NSGetExecutablePath(self, &size)) return 1;
  if (snprintf(script, sizeof script, "%s/../Resources/installer.sh", dirname(self)) >= (int)sizeof script) return 1;
  execl("/bin/bash", "bash", script, (char *)NULL);
  return 1;
}
