import { expect, it, vi } from "vitest";

it("points a cloned cascading dropdown at its copied parent in mock mode", async () => {
  vi.stubEnv("NEXT_PUBLIC_USE_MOCK_API", "true");
  try {
    const { formBuilderService } = await import("./form-builder-service");
    const [form] = await formBuilderService.getConfigurations("clone-test");
    const parent = form.fields[0];
    const child = form.fields.find((field) => field.type === "dependent-dropdown")!;
    child.dataSource!.chainLevels = [parent.id];
    await formBuilderService.updateConfiguration(form.id, { fields: form.fields });

    const copy = await formBuilderService.cloneConfiguration(form.id);
    const copiedChild = copy.fields.find((field) => field.type === "dependent-dropdown")!;
    expect(copy.fields[0].id).not.toBe(parent.id);
    expect(copiedChild.dataSource?.chainLevels).toEqual([copy.fields[0].id]);
    const original = await formBuilderService.getConfiguration(form.id);
    expect(original.fields.find((field) => field.id === child.id)?.dataSource?.chainLevels)
      .toEqual([parent.id]);
  } finally {
    vi.unstubAllEnvs();
  }
});
