# Product overview

## What glassbox is

A development tool that lets you understand a codebase without reading its code. It draws an interactive map one layer above the code: each component is a named capability ("Payment gateway", "Sign-in", "Order history") with its behaviours, inputs and outputs, connections, and the tests that verify each behaviour.

## Who it is for

- **Someone who directs software but doesn't read it line by line**: a product owner, a lead running AI agents, a founder. They want to know what the system does and how sure they can be of it.
- **An engineer new to a codebase**, who wants the shape of the system before opening files.
- **A reviewer of a pull request**, who wants to see what changed in behaviour rather than in lines.
- **AI agents**, which can ask the map instead of reading many files.

The first users are us, on our own repositories (r3y and Mavlas).

## The problem

Today the only way to know what software really does is to read the code, or trust documentation that drifts. Tests are the best evidence of behaviour, but they are scattered, named for code rather than for people, and nobody can see which behaviours have none.

## What a person sees

For each component:

- **Behaviours**, in plain words: "the same request twice charges once", "rejects an expired card".
- **Inputs and outputs**: what it takes and what it gives back, in domain terms.
- **Connections**: which components it talks to, and what flows between them.
- **Evidence**: the tests that verify each behaviour, and whether they last passed.

Gaps show up by themselves: a behaviour no test verifies, a test that verifies nothing stated, a component nobody can name.

You never have to open the code, but every claim links to the code and tests behind it.

## What it is not

- Not a code viewer or an IDE.
- Not a dependency graph of files and imports. Components are capabilities, not folders.
- Not documentation someone writes by hand and forgets.
