"use client";
const k = process.env.SUPABASE_SERVICE_ROLE_KEY;
const x = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;
function v(signature, expected){ return signature === expected; }
export async function POST(){ try{}catch(err){ return Response.json({ error: err.message }, {status:500}); } }
