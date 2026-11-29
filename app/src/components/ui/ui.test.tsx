import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { FilterChip } from "@/components/ui/filter-chip";
import { FloatingBadge } from "@/components/ui/floating-badge";
import { FloatingIconButton } from "@/components/ui/floating-icon-button";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";

describe("ui primitives", () => {
  it("renders badges, buttons and inputs", () => {
    render(
      <>
        <Badge variant="outline">novo</Badge>
        <Button variant="destructive" size="sm">
          apagar
        </Button>
        <Button asChild>
          <a href="/x">link</a>
        </Button>
        <Input placeholder="nome" />
        <Skeleton data-testid="skeleton" />
        <FloatingBadge position="sticky">badge</FloatingBadge>
        <FloatingIconButton aria-label="locate" size="lg" />
      </>,
    );

    expect(screen.getByText("novo")).toHaveClass("border");
    expect(screen.getByRole("button", { name: "apagar" })).toHaveClass("h-9");
    expect(screen.getByRole("link", { name: "link" })).toHaveAttribute("href", "/x");
    expect(screen.getByPlaceholderText("nome")).toBeInTheDocument();
    expect(screen.getByTestId("skeleton")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByText("badge")).toHaveClass("sticky");
    expect(screen.getByRole("button", { name: "locate" })).toHaveAttribute("type", "button");
  });

  it("filter chips reflect their pressed state and indicator", () => {
    const { rerender, container } = render(
      <FilterChip active indicatorClassName="bg-red-500">
        Grave
      </FilterChip>,
    );
    expect(screen.getByRole("button")).toHaveAttribute("aria-pressed", "true");
    expect(container.querySelector(".bg-red-500")).not.toBeNull();

    rerender(
      <FilterChip active={false} indicatorClassName="bg-red-500">
        Grave
      </FilterChip>,
    );
    expect(container.querySelector(".bg-red-500")).toBeNull();

    rerender(<FilterChip active={false}>Sem indicador</FilterChip>);
    expect(container.querySelector("span")).toBeNull();
  });

  it("segmented control and switch report changes", async () => {
    const onValueChange = vi.fn();
    const onCheckedChange = vi.fn();
    render(
      <>
        <SegmentedControl
          options={[
            { value: "km", label: "Km" },
            { value: "m", label: "Metros" },
          ]}
          value="km"
          onValueChange={onValueChange}
        />
        <Switch checked={false} onCheckedChange={onCheckedChange} aria-label="push" />
        <Switch checked onCheckedChange={vi.fn()} aria-label="on" disabled />
        <SegmentedControl options={[{ value: 1, label: "Um" }]} value={1} onValueChange={vi.fn()} disabled />
      </>,
    );

    await userEvent.click(screen.getByRole("radio", { name: "Metros" }));
    await userEvent.click(screen.getByRole("switch", { name: "push" }));

    expect(onValueChange).toHaveBeenCalledWith("m");
    expect(screen.getByRole("radio", { name: "Km" })).toHaveAttribute("aria-checked", "true");
    expect(onCheckedChange).toHaveBeenCalledWith(true);
    expect(screen.getByRole("switch", { name: "on" })).toBeDisabled();
  });

  it("drawer renders its parts when open", () => {
    render(
      <Drawer open>
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>Título</DrawerTitle>
            <DrawerDescription>Descrição</DrawerDescription>
          </DrawerHeader>
          <DrawerFooter>Rodapé</DrawerFooter>
        </DrawerContent>
      </Drawer>,
    );

    expect(screen.getByText("Título")).toBeInTheDocument();
    expect(screen.getByText("Descrição")).toBeInTheDocument();
    expect(screen.getByText("Rodapé")).toBeInTheDocument();
  });
});
