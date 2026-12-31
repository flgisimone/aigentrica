// System (F76-09): the settings of the open project and nothing else (F177, RQ6): its own settings with the Stitch key
// (F166-07), GitHub (F142-08) and what controls its plan. What applies to every project is in «Common settings».
import { GitHubTokens } from "@/components/github-token";
import { ProjectSettings } from "@/components/project-settings";
import { ViewHeader } from "@/components/shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { t } from "@/lib/i18n";
import { href } from "@/lib/route";

export function System() {
  return (
    <>
      <ViewHeader view="system">
        <a href={href("workspace", "settings")} className="mt-1 w-fit text-body-sm underline underline-offset-4">
          {t.projectSettings.common}
        </a>
      </ViewHeader>
      <div className="grid gap-6 lg:grid-cols-2">
        <ProjectSettings />
        <GitHubTokens />
        {/* F96-06 (GOV-09): what blocks and what only advises, as in guides/en/reference/plan-format.md. */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>
              <h2 className="text-headline-md font-semibold">{t.controlsHead}</h2>
            </CardTitle>
            <CardDescription>{t.controlsHint}</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  {t.controlsCols.map((h) => (
                    <TableHead key={h}>{h}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {t.controls.map(([control, who, kind]) => (
                  <TableRow key={control}>
                    <TableHead scope="row" className="font-normal whitespace-normal">
                      {control}
                    </TableHead>
                    <TableCell className="whitespace-normal">{who}</TableCell>
                    <TableCell className="whitespace-normal">{kind}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
