# Current tasks
- [x] Fix QZ connection readiness and distinguish connection failures from missing printers.
- [x] Refresh split inputs and original totals immediately before validation; preserve atomic conservation guards.
- [x] Test connection races and charge changes after opening the split dialog; verify compilation.

Verification: 11 automated regression tests passed. Preview sign-in smoke check passed. Physical printing and signed-in checkout were not tested: no workstation printer or matching user session is available here.
