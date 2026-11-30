"""Live permission tests. Requires a temporary test user session from lovable auth-session
and an owner browser storage state at OWNER_STORAGE_STATE. Never prints credentials.
Run with TEST_TEACHER_EMAIL identifying the disposable account.
"""
import asyncio
import os
from playwright.async_api import async_playwright
from lovable_playwright_defaults import signed_in_context

async def rpc(page, name, args):
    return await page.evaluate("""async ({name, args}) => {
        const {supabase} = await import('/src/integrations/supabase/client.ts');
        const {data, error} = await supabase.rpc(name, args);
        return {data, denied: Boolean(error)};
    }""", {"name": name, "args": args})

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        colleague_context = await signed_in_context(browser)
        colleague = await colleague_context.new_page()
        await colleague.goto('http://localhost:8080/espace', wait_until='networkidle')

        # Rule: an ordinary account cannot grant teacher access, even by calling the RPC.
        assert (await rpc(colleague, 'can_manage_teachers', {}))['data'] is False
        assert (await rpc(colleague, 'activate_teacher', {'_identifier': os.environ['TEST_TEACHER_EMAIL']}))['denied']
        print('PASS: un compte ordinaire ne peut pas activer un enseignant.')

        owner_context = await browser.new_context(storage_state=os.environ['OWNER_STORAGE_STATE'])
        owner = await owner_context.new_page()
        await owner.goto('http://localhost:8080/enseignant/', wait_until='networkidle')
        # Rule: the requested owner account has the management permission.
        assert (await rpc(owner, 'can_manage_teachers', {}))['data'] is True
        print('PASS: le compte de Maxime possède le droit de gestion.')

        # Rule: an existing student account cannot be promoted by the manager.
        student_identifier = os.environ.get('TEST_STUDENT_IDENTIFIER')
        if student_identifier:
            assert (await rpc(owner, 'activate_teacher', {'_identifier': student_identifier}))['denied']
            print('PASS: la promotion d’un compte élève est refusée.')

        # Rule: signed-out callers cannot invoke teacher activation.
        anonymous_context = await browser.new_context()
        anonymous = await anonymous_context.new_page()
        await anonymous.goto('http://localhost:8080/auth', wait_until='networkidle')
        assert (await rpc(anonymous, 'activate_teacher', {'_identifier': os.environ['TEST_TEACHER_EMAIL']}))['denied']
        print('PASS: activation interdite sans connexion.')

        # Rule: activation of an existing colleague persists teacher access.
        await owner.get_by_role('button', name='Gérer les enseignants').click()
        await owner.get_by_label('Identifiant du collègue').fill(os.environ['TEST_TEACHER_EMAIL'])
        await owner.get_by_role('button', name='Activer l’accès enseignant').click()
        await owner.get_by_role('status').filter(has_text='Accès enseignant activé').wait_for()
        roles = await colleague.evaluate("""async () => {
            const {supabase} = await import('/src/integrations/supabase/client.ts');
            const {data, error} = await supabase.from('user_roles').select('role');
            if (error) throw new Error('Impossible de relire les rôles');
            return data.map(row => row.role);
        }""")
        assert roles == ['teacher'], roles
        await colleague.goto('http://localhost:8080/enseignant/', wait_until='networkidle')
        await colleague.get_by_role('heading', name='Mes classes', exact=True).wait_for()
        print('PASS: activation réelle enregistrée et espace enseignant accessible.')

        # Rule: adding a teacher never delegates management rights.
        assert (await rpc(colleague, 'can_manage_teachers', {}))['data'] is False
        assert (await rpc(colleague, 'activate_teacher', {'_identifier': os.environ['TEST_TEACHER_EMAIL']}))['denied']
        assert await colleague.get_by_role('button', name='Gérer les enseignants').count() == 0
        print('PASS: le collègue ajouté ne peut pas gérer les enseignants.')

        # Rule: self-promotion to management is blocked at database level.
        denied = await colleague.evaluate("""async () => {
            const {supabase} = await import('/src/integrations/supabase/client.ts');
            const {data: {user}} = await supabase.auth.getUser();
            if (!user) throw new Error('Session absente');
            return Boolean((await supabase.from('teacher_managers').insert({user_id: user.id})).error);
        }""")
        assert denied is True
        print('PASS: impossible de s’attribuer le droit de gestion.')

        # Rule: repeating activation is harmless and does not create duplicate roles.
        assert (await rpc(owner, 'activate_teacher', {'_identifier': os.environ['TEST_TEACHER_EMAIL']}))['data'] == 'already_active'
        print('PASS: une seconde activation ne duplique pas les rôles.')
        await owner.screenshot(path='/tmp/browser/teacher-management/activated.png')
        await browser.close()

if __name__ == '__main__':
    asyncio.run(main())