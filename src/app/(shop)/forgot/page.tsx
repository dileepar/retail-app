import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { Field, Sheet } from "@/components/ui";
import { forgot } from "../actions";
export const metadata: Metadata = { title: "Reset password" };
export default function Forgot() { return <Sheet className="max-w-xl"><div className="stack"><h1>Reset password</h1><ActionForm action={forgot} submit="Email reset link"><Field label="Email" name="email" type="email" autoComplete="email" /></ActionForm></div></Sheet>; }
